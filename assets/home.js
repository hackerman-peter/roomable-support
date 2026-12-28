// All sections, downloads and the example are readable before enhancement.
const menu = document.querySelector("#main-nav");
const toggle = document.querySelector("#menu-toggle");
const compact = matchMedia("(max-width: 900px)");
function showMenu(open) {
  toggle.hidden = !compact.matches;
  menu.hidden = compact.matches && !open;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "Close" : "Menu";
}
showMenu(false);
toggle.addEventListener("click", () => showMenu(menu.hidden));
compact.addEventListener("change", () => showMenu(false));
menu.addEventListener("click", event => {
  if (event.target.closest("a")) showMenu(false);
});
document.addEventListener("keydown", event => {
  if (compact.matches && !menu.hidden && event.key === "Escape") {
    showMenu(false);
    toggle.focus();
  }
});
function dismissOutside(event) {
  if (compact.matches && !menu.hidden && !event.target.closest(".mast")) showMenu(false);
}
document.addEventListener("pointerdown", dismissOutside);
document.addEventListener("focusin", dismissOutside);

const walk = document.querySelector(".walk");
const steps = [...walk.querySelectorAll("li")];
const back = walk.querySelector("#back");
const next = walk.querySelector("#next");
const play = walk.querySelector("#play");
const statusLine = walk.querySelector("#step-status");
let current = 0;
let timer;
function stop() {
  clearTimeout(timer);
  timer = undefined;
  play.textContent = "Play through";
}
function displayStep(index, automatic = false) {
  if (!automatic || index === steps.length - 1) stop();
  current = index;
  steps.forEach((step, i) => {
    const active = i === index;
    step.querySelector("button")?.setAttribute("aria-expanded", String(active));
    step.querySelector(".explanation").hidden = !active;
    step.classList.toggle("active", active);
  });
  back.disabled = current === 0;
  next.textContent = current === steps.length - 1 ? "Start over" : "Next";
  statusLine.textContent = "Step " + (current + 1) + " of " + steps.length;
  if (timer) timer = setTimeout(() => displayStep(current + 1, true), 4200);
}
back.addEventListener("click", () => {
  displayStep(current - 1);
  if (back.disabled) next.focus({preventScroll: true});
});
next.addEventListener("click", () => displayStep((current + 1) % steps.length));
play.addEventListener("click", () => {
  if (timer) return stop();
  if (current === steps.length - 1) displayStep(0);
  play.textContent = "Pause";
  timer = setTimeout(() => displayStep(current + 1, true), 4200);
});
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
walk.classList.add("ready");
walk.querySelector(".controls").hidden = false;
displayStep(0);

// On smaller screens the transport controls replace the desktop step list.
const views = [...document.querySelectorAll("#features details")];
const wide = matchMedia("(min-width: 861px)");
function setStepControls() {
  steps.forEach((step, index) => {
    const heading = step.querySelector("h3");
    const title = heading.textContent;
    if (!wide.matches) {
      heading.textContent = title;
      return;
    }
    const button = document.createElement("button");
    button.textContent = title;
    button.setAttribute("aria-controls", step.querySelector(".explanation").id);
    button.setAttribute("aria-expanded", String(index === current));
    button.addEventListener("click", () => displayStep(index));
    heading.replaceChildren(button);
  });
}
setStepControls();
wide.addEventListener("change", setStepControls);
for (const view of views) {
  view.addEventListener("toggle", () => {
    if (!view.open) return;
    for (const other of views) if (other !== view) other.open = false;
    // Closing a tall preview above the selected feature can displace it offscreen.
    if (!wide.matches && view.getBoundingClientRect().top < document.querySelector(".mast").offsetHeight) {
      view.scrollIntoView({block: "start"});
    }
  });
}

const film = document.querySelector("#film");
const video = film.querySelector("video");
const watch = document.querySelector("#watch");
function openFilm() {
  stop();
  film.showModal();
  video.play().catch(() => {
    // Native controls stay available when autoplay is unavailable.
    if (video.error) film.querySelector("p").hidden = false;
  });
}
function showVideoError() {
  film.querySelector("p").hidden = false;
}
video.addEventListener("error", showVideoError);
video.lastElementChild.addEventListener("error", showVideoError);
film.addEventListener("close", () => video.pause());
film.querySelector("#close-film").addEventListener("click", () => film.close());
if (typeof film.showModal === "function") {
  watch.setAttribute("aria-haspopup", "dialog");
  watch.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openFilm();
  });
  if (location.hash === "#film") openFilm();
}
