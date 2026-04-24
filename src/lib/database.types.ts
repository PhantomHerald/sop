export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      categories: {
        Row: {
          id: string;
          name: string;
          description: string;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          name: string;
          barcode: string | null;
          category_id: string | null;
          price: number;
          cost: number;
          stock_quantity: number;
          low_stock_threshold: number;
          description: string;
          image_url: string;
          is_active: boolean;
          manager_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          barcode?: string | null;
          category_id?: string | null;
          price?: number;
          cost?: number;
          stock_quantity?: number;
          low_stock_threshold?: number;
          description?: string;
          image_url?: string;
          is_active?: boolean;
          manager_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          barcode?: string | null;
          category_id?: string | null;
          price?: number;
          cost?: number;
          stock_quantity?: number;
          low_stock_threshold?: number;
          description?: string;
          image_url?: string;
          is_active?: boolean;
          manager_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          id: string;
          name: string;
          email: string | null;
          phone: string | null;
          address: string;
          loyalty_points: number;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          address?: string;
          loyalty_points?: number;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string | null;
          phone?: string | null;
          address?: string;
          loyalty_points?: number;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      sales: {
        Row: {
          id: string;
          sale_number: string;
          customer_id: string | null;
          cashier_id: string | null;
          subtotal: number;
          tax_amount: number;
          discount_amount: number;
          total_amount: number;
          payment_method: string;
          payment_status: string;
          notes: string;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sale_number: string;
          customer_id?: string | null;
          cashier_id?: string | null;
          subtotal?: number;
          tax_amount?: number;
          discount_amount?: number;
          total_amount?: number;
          payment_method?: string;
          payment_status?: string;
          notes?: string;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sale_number?: string;
          customer_id?: string | null;
          cashier_id?: string | null;
          subtotal?: number;
          tax_amount?: number;
          discount_amount?: number;
          total_amount?: number;
          payment_method?: string;
          payment_status?: string;
          notes?: string;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      sales_items: {
        Row: {
          id: string;
          sale_id: string;
          product_id: string | null;
          product_name: string;
          quantity: number;
          unit_price: number;
          subtotal: number;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sale_id: string;
          product_id?: string | null;
          product_name: string;
          quantity: number;
          unit_price: number;
          subtotal: number;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sale_id?: string;
          product_id?: string | null;
          product_name?: string;
          quantity?: number;
          unit_price?: number;
          subtotal?: number;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          sale_id: string;
          amount: number;
          payment_method: string;
          reference_number: string;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sale_id: string;
          amount: number;
          payment_method: string;
          reference_number?: string;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sale_id?: string;
          amount?: number;
          payment_method?: string;
          reference_number?: string;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      inventory_adjustments: {
        Row: {
          id: string;
          product_id: string;
          adjustment_type: string;
          quantity_change: number;
          reason: string;
          adjusted_by: string | null;
          manager_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          adjustment_type: string;
          quantity_change: number;
          reason?: string;
          adjusted_by?: string | null;
          manager_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          adjustment_type?: string;
          quantity_change?: number;
          reason?: string;
          adjusted_by?: string | null;
          manager_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          role: "manager" | "cashier";
          manager_id: string | null;
          shift_assignment: string;
          is_active: boolean;
          override_pin_hash: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          role?: "manager" | "cashier";
          manager_id?: string | null;
          shift_assignment?: string;
          is_active?: boolean;
          override_pin_hash?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          role?: "manager" | "cashier";
          manager_id?: string | null;
          shift_assignment?: string;
          is_active?: boolean;
          override_pin_hash?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      current_user_role: {
        Args: Record<string, never>;
        Returns: Database["public"]["Enums"]["app_role"];
      };
      current_manager_id: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      ensure_current_user_profile: {
        Args: {
          input_email?: string | null;
          input_full_name?: string | null;
        };
        Returns: Database["public"]["Tables"]["profiles"]["Row"];
      };
      is_manager: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_active_user: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      manager_approve_override: {
        Args: {
          manager_email: string;
          manager_pin: string;
        };
        Returns: boolean;
      };
      set_manager_override_pin: {
        Args: {
          manager_pin: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "manager" | "cashier";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
