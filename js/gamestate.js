// Is the pixel game switched on for you? (profiles.game_on, the switch on the Me page.) Off hides every
// game page, card and coin message; pets, coins and levels stay in the database for when it's back on.
let on = true;
export const gameOn = () => on;
export const setGameState = v => { on = v !== false; };

// Is the Food tab shown for you? (food_settings.show_tab; no row means off)
let food = false;
export const foodOn = () => food;
export const setFoodState = v => { food = v === true; };
