"use strict";
const contents = document.querySelector(".contents");
const desktop = matchMedia("(min-width: 861px)");
function arrangeContents() {
  contents.open = desktop.matches;
}
arrangeContents();
desktop.addEventListener("change", arrangeContents);
