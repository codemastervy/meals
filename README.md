# Meals

Plan the week's dinners and the shopping list writes itself.

**[Try the live demo](https://codemastervy.github.io/meals/)**. Nothing to sign up for; anything you enter stays in your browser.

<p>
  <img src="docs/screenshots/laptop.png" alt="meals on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another meals screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="meals on a phone" width="280"></p>

- **Week planner:** a card per day; pick a recipe or just write "Leftovers" or "Takeaway". Change how many people each meal is for.
- **Fill empty days** with recipes you haven't had for a while (never the same one twice in a week), or copy last week.
- **Recipes:** paste ingredients one per line as you'd write them ("1 1/2 cups red lentils", "400g crushed tomatoes (1 can)", "2 cloves garlic, crushed") and they're understood. Scale any recipe to the number of people. Tags and search.
- **Shopping list:** every planned meal's ingredients, scaled and added together ("onion 3", "beef mince 1.2kg", grams and kilos, teaspoons and cups converted), sorted into supermarket aisles, with which meal each item is for. Tick things off, mark what's already in the cupboard, add extras, and share the list to another phone.
- **Private:** everything is stored in your browser. Back up and restore as a file.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```
