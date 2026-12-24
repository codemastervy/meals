# Meals

Plan the week's dinners and the shopping list writes itself.

**[Open the app](https://codemastervy.github.io/meals/)**. It's the full app, not a demo: nothing to sign up for, and everything you enter is saved in your browser on your device.

<p>
  <img src="docs/screenshots/laptop.png" alt="meals on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another meals screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="meals on a phone" width="280"></p>

- **Week planner:** a card per day; pick a recipe or just write "Leftovers" or "Takeaway". Change how many people each meal is for, move it to another day or swap it for something else.
- **Fill empty days** with recipes you haven't had for a while (never the same one twice in a week), or copy last week.
- **Recipes:** paste ingredients one per line as you'd write them ("1 1/2 cups red lentils", "400g crushed tomatoes (1 can)", "2 cloves garlic, crushed") and they're understood. Scale any recipe to the number of people. Paste a whole recipe from a website and it's sorted into the right boxes. Tags, favourites and search.
- **Cooking:** the screen stays on, ingredients and steps tick off as you go, and steps like "simmer 30 minutes" get their own timer.
- **Shopping list:** every planned meal's ingredients, scaled and added together ("onion 3", "beef mince 1.2kg", grams and kilos, teaspoons and cups converted), sorted into supermarket aisles, with which meal each item is for. Tick things off, mark what's already in the cupboard, add extras or all your usuals at once, move things to another aisle, and share the list to another phone.
- **Private:** everything is stored in your browser, and it opens without a connection. Back up and restore as a file.

## Sync across devices (optional, not switched on)

A Cloudflare Worker with passkey sign-in and a D1 database is ready in `worker/`, and the app side is in `src/cloud/`. It stays off until you deploy the Worker and set one repo variable. See [docs/CLOUD.md](docs/CLOUD.md).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```
