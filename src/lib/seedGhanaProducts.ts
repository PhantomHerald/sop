import { supabase } from "./supabase";

type SeedCategoryName = "Beverages" | "Groceries" | "Personal Care";

interface SeedProduct {
  name: string;
  barcode: string;
  category: SeedCategoryName;
  price: number;
  cost: number;
  stock_quantity: number;
  low_stock_threshold: number;
  description: string;
}

interface CategoryRow {
  id: string;
  name: string;
}

interface ProductBarcodeRow {
  barcode: string | null;
}

const categorySeed: Array<{ name: SeedCategoryName; description: string }> = [
  {
    name: "Beverages",
    description: "Drinks and water products common in Ghanaian retail stores",
  },
  {
    name: "Groceries",
    description: "Packaged food and pantry staples",
  },
  {
    name: "Personal Care",
    description: "Daily home and personal care essentials",
  },
];

const productSeed: SeedProduct[] = [
  {
    name: "Voltic Natural Mineral Water 1.5L",
    barcode: "GH-BEV-0001",
    category: "Beverages",
    price: 8.5,
    cost: 6.2,
    stock_quantity: 120,
    low_stock_threshold: 20,
    description: "Popular bottled water in Ghana",
  },
  {
    name: "Bel Aqua Water 750ml",
    barcode: "GH-BEV-0002",
    category: "Beverages",
    price: 6,
    cost: 4.2,
    stock_quantity: 100,
    low_stock_threshold: 20,
    description: "Affordable bottled water option",
  },
  {
    name: "FanYogo Strawberry Drink 200ml",
    barcode: "GH-BEV-0003",
    category: "Beverages",
    price: 7,
    cost: 5,
    stock_quantity: 80,
    low_stock_threshold: 15,
    description: "Ready-to-drink yogurt beverage by Fan Milk",
  },
  {
    name: "Coca-Cola PET 1.5L",
    barcode: "GH-BEV-0004",
    category: "Beverages",
    price: 18,
    cost: 13.4,
    stock_quantity: 90,
    low_stock_threshold: 15,
    description: "Common family-size soft drink",
  },
  {
    name: "Indomie Chicken Noodles 70g",
    barcode: "GH-GRO-0001",
    category: "Groceries",
    price: 9,
    cost: 6.8,
    stock_quantity: 150,
    low_stock_threshold: 30,
    description: "Fast-moving instant noodles",
  },
  {
    name: "Tasty Tom Tomato Mix 210g",
    barcode: "GH-GRO-0002",
    category: "Groceries",
    price: 10.5,
    cost: 8.1,
    stock_quantity: 90,
    low_stock_threshold: 20,
    description: "Tomato mix for stews and soups",
  },
  {
    name: "Milo Refill Sachet 400g",
    barcode: "GH-GRO-0003",
    category: "Groceries",
    price: 46,
    cost: 38.5,
    stock_quantity: 70,
    low_stock_threshold: 10,
    description: "Breakfast cocoa beverage staple",
  },
  {
    name: "Ideal Milk Tin 170g",
    barcode: "GH-GRO-0004",
    category: "Groceries",
    price: 11.5,
    cost: 8.9,
    stock_quantity: 80,
    low_stock_threshold: 15,
    description: "Evaporated milk for tea and cooking",
  },
  {
    name: "Key Soap Green Bar",
    barcode: "GH-CARE-0001",
    category: "Personal Care",
    price: 16,
    cost: 12.2,
    stock_quantity: 60,
    low_stock_threshold: 10,
    description: "Popular Ghanaian household soap",
  },
  {
    name: "Medisoft Antiseptic 750ml",
    barcode: "GH-CARE-0002",
    category: "Personal Care",
    price: 24,
    cost: 18,
    stock_quantity: 45,
    low_stock_threshold: 8,
    description: "General-use antiseptic liquid",
  },
];

let seededOnce = false;

export async function ensureGhanaProductsSeed(): Promise<void> {
  if (seededOnce) return;

  const sb = supabase as any;

  const { data: categories, error: categoriesError } = await sb
    .from("categories")
    .select("id, name");

  if (categoriesError) return;

  const existingCategoryNames = new Set(
    ((categories || []) as CategoryRow[]).map((c: CategoryRow) => c.name),
  );
  const missingCategories = categorySeed.filter(
    (category) => !existingCategoryNames.has(category.name),
  );

  if (missingCategories.length > 0) {
    const { error } = await sb.from("categories").insert(
      missingCategories.map((category) => ({
        name: category.name,
        description: category.description,
      })),
    );

    if (error) return;
  }

  const { data: refreshedCategories, error: refreshedCategoriesError } =
    await sb.from("categories").select("id, name");

  if (refreshedCategoriesError || !refreshedCategories) return;

  const categoryIdByName = new Map(
    ((refreshedCategories || []) as CategoryRow[]).map(
      (category: CategoryRow) => [category.name, category.id],
    ),
  );

  const barcodes = productSeed.map((product) => product.barcode);
  const { data: existingProducts, error: existingProductsError } = await sb
    .from("products")
    .select("barcode")
    .in("barcode", barcodes);

  if (existingProductsError) return;

  const existingBarcodes = new Set(
    ((existingProducts || []) as ProductBarcodeRow[]).map(
      (product: ProductBarcodeRow) => product.barcode,
    ),
  );
  const missingProducts = productSeed.filter(
    (product) => !existingBarcodes.has(product.barcode),
  );

  if (missingProducts.length === 0) {
    seededOnce = true;
    return;
  }

  const insertPayload = missingProducts
    .map((product) => {
      const categoryId = categoryIdByName.get(product.category);
      if (!categoryId) return null;

      return {
        name: product.name,
        barcode: product.barcode,
        category_id: categoryId,
        price: product.price,
        cost: product.cost,
        stock_quantity: product.stock_quantity,
        low_stock_threshold: product.low_stock_threshold,
        description: product.description,
        is_active: true,
      };
    })
    .filter((value): value is NonNullable<typeof value> => Boolean(value));

  if (insertPayload.length === 0) return;

  const { error: insertError } = await sb
    .from("products")
    .insert(insertPayload);
  if (!insertError) {
    seededOnce = true;
  }
}
