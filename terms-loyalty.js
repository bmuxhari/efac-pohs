/* Terms page: the loyalty rules with the amounts set in admin > Offers. If they can't be read, the page keeps its own text. */
import { loadMenu } from "./menu-loader.js";
import { loyaltyRules } from "./menu-data.js";

loadMenu().then((loaded) => {
  if (loaded) document.querySelector("#loyaltyRules").replaceChildren(...loyaltyRules().map((line) => Object.assign(document.createElement("li"), { textContent: line })));
});
