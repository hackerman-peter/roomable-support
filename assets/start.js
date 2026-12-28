"use strict";

// Only the worked example changes. No landlord or tenancy data is entered here.
const frequency = document.querySelector("#frequency");
const amount = document.querySelector("output b");
const example = document.querySelector("#part-payment");
const dollars = new Intl.NumberFormat("en-AU", {
  style: "currency", currency: "AUD", maximumFractionDigits: 0
});
function showAmount() {
  const weeks = Number(frequency.value);
  const due = 300 * weeks;
  const received = 200 * weeks;
  amount.textContent = dollars.format(due);
  example.textContent = `If ${dollars.format(received)} of ${dollars.format(due)} arrived, ${dollars.format(due - received)} stays due. If nothing arrived, leave the item open.`;
}
frequency.hidden = false;
document.querySelector('label[for="frequency"]').hidden = false;
showAmount();
frequency.addEventListener("change", showAmount);
window.addEventListener("pageshow", showAmount);

const copy = document.querySelector("#copy");
const result = document.querySelector("#copy-result");
const guide = document.querySelector('link[rel="canonical"]').href;
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(guide);
      result.textContent = "Guide link copied";
    } catch {
      result.textContent = guide;
    }
  });
}
