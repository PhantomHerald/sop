import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Database } from "../lib/database.types";

type AppRole = Database["public"]["Enums"]["app_role"];

type UserProfile = Database["public"]["Tables"]["profiles"]["Row"];

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  role: AppRole | null;
  authIssue: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUpManager: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  verifyManagerOverride: (
    managerEmail: string,
    managerPin: string,
  ) => Promise<boolean>;
  setManagerOverridePin: (managerPin: string) => Promise<void>;
  resetStaleSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [authIssue, setAuthIssue] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setProfile(null);
    setRole(null);
  }, []);

  const resetStaleSession = useCallback(async () => {
    await supabase.auth.signOut();
    clearAuthState();
    setAuthIssue(null);
  }, [clearAuthState]);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    return { data, error };
  }, []);

  const buildFallbackProfile = useCallback((activeUser: User): UserProfile => {
    const fullNameFromMetadata =
      typeof activeUser.user_metadata?.full_name === "string"
        ? activeUser.user_metadata.full_name
        : "";

    const managerIdFromMetadata =
      typeof activeUser.user_metadata?.manager_id === "string"
        ? activeUser.user_metadata.manager_id
        : null;

    const isActiveFromMetadata =
      typeof activeUser.user_metadata?.is_active === "boolean"
        ? activeUser.user_metadata.is_active
        : true;

    const requestedRole =
      typeof activeUser.user_metadata?.signup_role === "string"
        ? activeUser.user_metadata.signup_role
        : typeof activeUser.user_metadata?.role === "string"
          ? activeUser.user_metadata.role
          : "manager";

    const fallbackRole: AppRole =
      requestedRole === "cashier" ? "cashier" : "manager";

    return {
      id: activeUser.id,
      email: activeUser.email ?? "",
      full_name: fullNameFromMetadata,
      role: fallbackRole,
      manager_id:
        fallbackRole === "manager" ? activeUser.id : managerIdFromMetadata,
      shift_assignment: "",
      is_active: isActiveFromMetadata,
      override_pin_hash: null,
      created_by: activeUser.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }, []);

  const getValidatedSessionUser =
    useCallback(async (): Promise<User | null> => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        return null;
      }

      const firstVerification = await supabase.auth.getUser();

      if (!firstVerification.error && firstVerification.data.user) {
        return firstVerification.data.user;
      }

      const { data: refreshedData, error: refreshError } =
        await supabase.auth.refreshSession();

      if (refreshError || !refreshedData.session) {
        return null;
      }

      const secondVerification = await supabase.auth.getUser();

      if (secondVerification.error || !secondVerification.data.user) {
        return null;
      }

      return secondVerification.data.user;
    }, []);

  const loadProfile = useCallback(
    async (activeUser: User | null) => {
      if (!activeUser) {
        clearAuthState();
        setAuthIssue(null);
        return;
      }

      const isSameAuthenticatedUser = async () => {
        const {
          data: { user: latestUser },
        } = await supabase.auth.getUser();

        return latestUser?.id === activeUser.id;
      };

      const { data, error } = await fetchProfile(activeUser.id);

      if (!(await isSameAuthenticatedUser())) {
        return;
      }

      if (error || !data) {
        const fallbackProfile = buildFallbackProfile(activeUser);
        setProfile(fallbackProfile);
        setRole(fallbackProfile.role);
        setAuthIssue(
          "Profile sync is pending on Supabase. You can continue, but apply the latest migrations for full permissions.",
        );
        return;
      }

      if (!data.is_active) {
        await supabase.auth.signOut();
        clearAuthState();
        setAuthIssue("This account is inactive. Contact your manager.");
        return;
      }

      if (data.role === "cashier" && "manager_id" in data && !data.manager_id) {
        const promotedProfile = {
          ...data,
          role: "manager" as AppRole,
          manager_id: data.id,
        };
        setProfile(promotedProfile as UserProfile);
        setRole("manager");
        setAuthIssue(
          "Cashier assignment was incomplete. Temporary manager access enabled until profile sync is fixed.",
        );
        return;
      }

      setProfile(data);
      setRole(data.role);
      setAuthIssue(null);
    },
    [buildFallbackProfile, clearAuthState, fetchProfile],
  );

  const refreshProfile = useCallback(async () => {
    await loadProfile(user);
  }, [loadProfile, user]);

  useEffect(() => {
    let isMounted = true;

    const syncAuthState = async (activeUser: User | null) => {
      if (!isMounted) return;
      setLoading(true);
      setUser(activeUser);
      await loadProfile(activeUser);
      if (isMounted) {
        setLoading(false);
      }
    };

    const hydrateAuth = async () => {
      const validatedUser = await getValidatedSessionUser();

      if (!isMounted) return;

      if (!validatedUser) {
        await supabase.auth.signOut({ scope: "local" });
        await syncAuthState(null);
        return;
      }

      await syncAuthState(validatedUser);
    };

    void hydrateAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;

      // Token refresh events happen in the background and should not
      // re-run full profile loading, otherwise the UI can flicker/loop.
      if (event === "TOKEN_REFRESHED") {
        if (session?.user) {
          setUser(session.user);
        }
        return;
      }

      void syncAuthState(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [getValidatedSessionUser, loadProfile]);

  const signIn = async (email: string, password: string) => {
    setAuthIssue(null);
    clearAuthState();

    // Remove any stale local token before creating a fresh session.
    await supabase.auth.signOut({ scope: "local" });

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  };

  const signUpManager = async (
    fullName: string,
    email: string,
    password: string,
  ) => {
    const isConnectivityIssue = (err: unknown) => {
      if (!(err instanceof Error)) return false;

      const normalized = err.message.toLowerCase();
      return (
        normalized.includes("failed to fetch") ||
        normalized.includes("failed to send a request") ||
        normalized.includes("network")
      );
    };

    const getEdgeFunctionErrorMessage = async (
      err: unknown,
      fallbackMessage: string,
    ) => {
      if (!(err instanceof Error)) {
        return fallbackMessage;
      }

      const edgeError = err as Error & { context?: Response };

      if (edgeError.context) {
        try {
          const jsonPayload = (await edgeError.context
            .clone()
            .json()) as { error?: string; message?: string };
          if (jsonPayload?.error || jsonPayload?.message) {
            return jsonPayload.error || jsonPayload.message || fallbackMessage;
          }
        } catch {
          // Ignore JSON parse failures and continue with text parsing.
        }

        try {
          const textPayload = (await edgeError.context.clone().text()).trim();
          if (textPayload) {
            return textPayload;
          }
        } catch {
          // Ignore text parse failures and continue with default fallback.
        }
      }

      return edgeError.message || fallbackMessage;
    };

    try {
      const { data, error: invokeError } = await supabase.functions.invoke(
        "register-manager",
        {
          body: {
            fullName,
            email,
            password,
          },
        },
      );

      if (invokeError) {
        throw invokeError;
      }

      const result = (data ?? {}) as { error?: string };
      if (result.error) {
        throw new Error(result.error || "Unable to create manager account.");
      }

      await signIn(email, password);
      return;
    } catch (registerError) {
      if (!isConnectivityIssue(registerError)) {
        const parsedMessage = await getEdgeFunctionErrorMessage(
          registerError,
          "Unable to create manager account.",
        );
        throw new Error(parsedMessage);
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            signup_role: "manager",
          },
        },
      });

      if (error) {
        throw error;
      }

      if (!data.session) {
        setAuthIssue(
          "Manager account created. If email confirmation is enabled in Supabase Auth, verify your email before signing in.",
        );
      }
    }
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    clearAuthState();
    setAuthIssue(null);
  };

  const verifyManagerOverride = async (
    managerEmail: string,
    managerPin: string,
  ) => {
    const { data, error } = await supabase.rpc("manager_approve_override", {
      manager_email: managerEmail,
      manager_pin: managerPin,
    });

    if (error) {
      throw error;
    }

    return Boolean(data);
  };

  const setManagerOverridePin = async (managerPin: string) => {
    const { error } = await supabase.rpc("set_manager_override_pin", {
      manager_pin: managerPin,
    });
    if (error) {
      throw error;
    }

    await refreshProfile();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        authIssue,
        loading,
        signIn,
        signUpManager,
        signOut,
        refreshProfile,
        verifyManagerOverride,
        setManagerOverridePin,
        resetStaleSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
