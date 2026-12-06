import { readFileSync } from "node:fs";
// Fills a fresh Mealie with the same recipes, labels, shopping list, cookbook and
// meal plan on every run, so the screenshots only change when the frontend does.
const BASE = process.env.MEALIE_URL || "http://localhost:9000";

async function api(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const login = await fetch(BASE + "/api/auth/token", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: "username=changeme%40example.com&password=MyPassword",
});
const { access_token: token } = await login.json();
const call = (m, p, b) => api(m, p, b, token);

// Mealie gives each new user one of three avatars at random: use the first one every time.
const me = await call("GET", "/api/users/self");
const form = new FormData();
form.append("profile", new Blob([readFileSync(new URL("../../mealie/assets/users/random_1.webp", import.meta.url))], { type: "image/webp" }), "profile.webp");
const upload = await fetch(`${BASE}/api/users/${me.id}/image`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
if (!upload.ok) throw new Error(`avatar upload: ${upload.status} ${await upload.text()}`);

// Mealie lists a recipe's tags, categories and tools in the order of their random
// UUIDs. Recreate each one until its UUID sorts after the previous one, so the
// order on the page is the same on every run.
async function createInOrder(path, names, extra = {}) {
  const made = {};
  let last = "";
  for (const name of names) {
    for (;;) {
      const item = await call("POST", path, { name, ...extra });
      if (item.id.replaceAll("-", "") > last) { last = item.id.replaceAll("-", ""); made[name] = item; break; }
      await call("DELETE", `${path}/${item.id}`);
    }
  }
  return made;
}
const tags = await createInOrder("/api/organizers/tags", ["Baking", "Breakfast", "Make Ahead", "Quick", "Vegetarian", "Weeknight"]);
const cats = await createInOrder("/api/organizers/categories", ["Bread", "Breakfast", "Dessert", "Dinner", "Soup"]);
const tools = await createInOrder("/api/organizers/tools", ["Blender", "Dutch Oven", "Sheet Pan", "Stand Mixer"]);

const ing = (...notes) => notes.map((note) => ({ note, display: note, disableAmount: true, quantity: 0 }));
const steps = (...texts) => texts.map((text) => ({ text, title: "", ingredientReferences: [] }));

const recipes = [
  {
    name: "Overnight Oats",
    description:
      "Creamy oats that soak in the fridge overnight, ready to eat in the morning. Adapted from https://www.example.com/recipes/breakfast/overnight-oats-with-chia-seeds-and-berries-make-ahead-version",
    recipeYield: "2 jars", recipeServings: 2, prepTime: "10 minutes", totalTime: "8 hours 10 minutes",
    tags: ["Breakfast", "Make Ahead", "Vegetarian"], cats: ["Breakfast"], tools: [], rating: 4,
    ingredients: ing("1 cup rolled oats", "1 cup milk", "1/2 cup Greek yogurt", "2 tbsp chia seeds", "1 tbsp maple syrup", "1/2 tsp vanilla extract", "1 cup mixed berries"),
    instructions: steps("Stir the oats, milk, yogurt, chia seeds, maple syrup and vanilla together in a bowl.", "Divide between two jars, cover and refrigerate overnight.", "Top with the berries just before serving."),
    notes: [{ title: "Storage", text: "Keeps for up to three days in the fridge." }],
  },
  {
    name: "Tomato Basil Soup",
    description: "A smooth, bright soup made from canned tomatoes, finished with fresh basil and a little cream.",
    recipeYield: "4 bowls", recipeServings: 4, prepTime: "10 minutes", performTime: "30 minutes", totalTime: "40 minutes",
    tags: ["Vegetarian", "Weeknight"], cats: ["Soup", "Dinner"], tools: ["Dutch Oven", "Blender"], rating: 5,
    ingredients: ing("2 tbsp olive oil", "1 onion, diced", "3 cloves garlic, minced", "2 cans (800 g) whole tomatoes", "2 cups vegetable stock", "1/2 cup cream", "1 handful fresh basil", "Salt and pepper"),
    instructions: steps("Warm the oil in a Dutch oven and cook the onion until soft, about 8 minutes.", "Add the garlic and cook for 1 minute.", "Add the tomatoes and stock, bring to a simmer and cook for 20 minutes.", "Blend until smooth, stir in the cream and basil, and season to taste."),
    nutrition: { calories: "210", fatContent: "12", proteinContent: "5", carbohydrateContent: "22", fiberContent: "5", sodiumContent: "640", sugarContent: "11" },
    notes: [],
  },
  {
    name: "Sheet Pan Chicken Fajitas",
    description: "Peppers, onions and spiced chicken roasted on one tray, served in warm tortillas.",
    recipeYield: "4 servings", recipeServings: 4, prepTime: "15 minutes", performTime: "25 minutes", totalTime: "40 minutes",
    tags: ["Quick", "Weeknight"], cats: ["Dinner"], tools: ["Sheet Pan"], rating: 4,
    ingredients: ing("600 g chicken thighs, sliced", "3 bell peppers, sliced", "1 red onion, sliced", "2 tbsp olive oil", "2 tsp chili powder", "1 tsp ground cumin", "1 tsp smoked paprika", "8 flour tortillas", "1 lime"),
    instructions: steps("Heat the oven to 220 °C.", "Toss the chicken, peppers and onion with the oil and spices on a sheet pan.", "Roast for 25 minutes, stirring once halfway.", "Squeeze over the lime and serve in warm tortillas."),
    notes: [],
  },
  {
    name: "Classic Banana Bread",
    description: "Moist banana bread with a crackly top. Use the ripest bananas you have.",
    recipeYield: "1 loaf", recipeServings: 10, prepTime: "15 minutes", performTime: "1 hour", totalTime: "1 hour 15 minutes",
    tags: ["Baking", "Vegetarian"], cats: ["Bread", "Dessert"], tools: ["Stand Mixer"], rating: 5,
    ingredients: ing("3 ripe bananas", "1/3 cup melted butter", "3/4 cup sugar", "1 egg", "1 tsp vanilla extract", "1 tsp baking soda", "1 pinch salt", "1 1/2 cups flour"),
    instructions: steps("Heat the oven to 175 °C and butter a loaf tin.", "Mash the bananas and mix in the butter, sugar, egg and vanilla.", "Stir in the baking soda, salt and flour until just combined.", "Bake for 55 to 65 minutes, until a skewer comes out clean."),
    notes: [{ title: "Tip", text: "Freeze overripe bananas in their skins and thaw them before baking." }],
  },
  {
    name: "Lemon Garlic Pasta",
    description: "Spaghetti tossed with lemon, garlic, parmesan and plenty of black pepper.",
    recipeYield: "2 plates", recipeServings: 2, prepTime: "5 minutes", performTime: "15 minutes", totalTime: "20 minutes",
    tags: ["Quick", "Vegetarian", "Weeknight"], cats: ["Dinner"], tools: [], rating: 3,
    ingredients: ing("200 g spaghetti", "3 tbsp butter", "4 cloves garlic, sliced", "1 lemon, zest and juice", "1/2 cup grated parmesan", "Black pepper"),
    instructions: steps("Cook the spaghetti in salted water and keep a cup of the pasta water.", "Melt the butter and cook the garlic gently for 2 minutes.", "Toss the pasta with the garlic butter, lemon, parmesan and a splash of pasta water.", "Season with plenty of black pepper."),
    notes: [],
  },
  {
    name: "Blueberry Pancakes",
    description: "Fluffy buttermilk pancakes studded with blueberries.",
    recipeYield: "12 pancakes", recipeServings: 4, prepTime: "10 minutes", performTime: "20 minutes", totalTime: "30 minutes",
    tags: ["Breakfast", "Vegetarian"], cats: ["Breakfast"], tools: [], rating: 4,
    ingredients: ing("2 cups flour", "2 tbsp sugar", "2 tsp baking powder", "1/2 tsp baking soda", "2 cups buttermilk", "2 eggs", "3 tbsp melted butter", "1 cup blueberries"),
    instructions: steps("Whisk the dry ingredients together.", "Whisk the buttermilk, eggs and butter, then stir into the dry ingredients.", "Cook ladlefuls on a hot buttered pan, scattering over blueberries, until golden on both sides."),
    notes: [],
  },
];

const slugs = {};
for (const r of recipes) {
  const slug = await call("POST", "/api/recipes", { name: r.name });
  slugs[r.name] = slug;
  const current = await call("GET", `/api/recipes/${slug}`);
  await call("PUT", `/api/recipes/${slug}`, {
    ...current,
    description: r.description,
    recipeYield: r.recipeYield,
    recipeServings: r.recipeServings,
    prepTime: r.prepTime ?? null,
    performTime: r.performTime ?? null,
    totalTime: r.totalTime ?? null,
    rating: r.rating,
    tags: r.tags.map((t) => tags[t]),
    recipeCategory: r.cats.map((c) => cats[c]),
    tools: r.tools.map((t) => tools[t]),
    recipeIngredient: r.ingredients,
    recipeInstructions: r.instructions,
    notes: r.notes,
    nutrition: { ...current.nutrition, ...(r.nutrition || {}) },
    settings: { ...current.settings, showNutrition: !!r.nutrition },
  });
}

const labels = {};
for (const [name, color] of [["Produce", "#4CAF50"], ["Dairy", "#FFF59D"], ["Bakery", "#5D4037"], ["Pantry", "#FF9800"], ["Meat", "#E53935"]]) {
  labels[name] = await call("POST", "/api/groups/labels", { name, color });
}

const list = await call("POST", "/api/households/shopping/lists", { name: "Weekly groceries" });
await call("POST", "/api/households/shopping/lists", { name: "Party supplies for the summer barbecue at the lake house" });
const items = [
  ["Bananas", "Produce"], ["Bell peppers", "Produce"], ["Fresh basil", "Produce"], ["Lemons", "Produce"],
  ["Milk", "Dairy"], ["Greek yogurt", "Dairy"], ["Parmesan", "Dairy"],
  ["Flour tortillas", "Bakery"], ["Sourdough loaf", "Bakery"],
  ["Rolled oats", "Pantry"], ["Spaghetti", "Pantry"], ["Canned tomatoes", "Pantry"],
  ["Chicken thighs", "Meat"],
];
for (const [i, [note, label]] of items.entries()) {
  await call("POST", "/api/households/shopping/items", {
    shoppingListId: list.id, note, display: note, quantity: 1, labelId: labels[label].id, position: i,
    checked: note === "Milk",
  });
}

await call("POST", "/api/households/cookbooks", {
  name: "Weeknight Dinners", description: "Fast dinners for busy evenings.", public: false,
  queryFilterString: `tags.name IN ["Weeknight"]`,
});

// The screenshots fix the browser clock at 2026-01-15, a Thursday.
const plan = [["2026-01-12", "Tomato Basil Soup"], ["2026-01-13", "Sheet Pan Chicken Fajitas"], ["2026-01-14", "Lemon Garlic Pasta"],
  ["2026-01-15", "Overnight Oats", "breakfast"], ["2026-01-15", "Tomato Basil Soup"], ["2026-01-17", "Blueberry Pancakes", "breakfast"]];
for (const [date, name, entryType = "dinner"] of plan) {
  const recipe = await call("GET", `/api/recipes/${slugs[name]}`);
  await call("POST", "/api/households/mealplans", { date, entryType, recipeId: recipe.id, title: "", text: "" });
}

console.log(JSON.stringify({ slugs, list: list.id }));
