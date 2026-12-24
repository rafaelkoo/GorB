// Is the pixel game switched on for you? (profiles.game_on, the switch on the Me page.) Off hides every
// game page, card and coin message; pets, coins and levels stay in the database for when it's back on.
let on = true;
export const gameOn = () => on;
export const setGameState = v => { on = v !== false; };
