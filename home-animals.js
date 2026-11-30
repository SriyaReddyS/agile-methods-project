/* Homepage featured cards reuse the shared card component (animal-cards.js)
 * and the same verified data objects as the directory. */
document.addEventListener("DOMContentLoaded", function () {
    if (typeof ANIMALS === "undefined" || typeof renderAnimalCards !== "function") return;

    const target = document.querySelector("[data-home-animals]");
    if (target) {
        const featuredIds = [
            "amur-leopard", "sumatran-orangutan", "hawksbill-sea-turtle",
            "red-panda", "blue-whale", "snow-leopard"
        ];
        renderAnimalCards(featuredIds.map(getAnimalById).filter(Boolean), target);
    }

    fillHeroAnimal(document.querySelector("[data-hero-animal]"));
});

// Hero photo: alt text, status tag and licence credit come from the species
// record, so the homepage never drifts from animal-data.js.
function fillHeroAnimal(figure) {
    if (!figure) return;

    const animal = getAnimalById(figure.getAttribute("data-hero-animal"));
    const img = figure.querySelector("img");
    if (!animal || !animal.image || !img) return;

    if (animal.image.alt) img.alt = animal.image.alt;

    const tag = figure.querySelector(".hero-media-tag");
    const status = figure.querySelector("[data-hero-status]");
    if (tag && status && animal.status && animal.status.label) {
        figure.querySelector("[data-hero-name]").textContent = animal.commonName;
        status.textContent = animal.status.label;
        status.classList.add(getStatusClass(animal.status));
        tag.href = getAnimalProfileUrl(animal);
        tag.setAttribute("aria-label", animal.commonName + ", " + animal.status.label + ". View profile");
        tag.hidden = false;
    }

    const credit = figure.querySelector("[data-hero-credit]");
    if (credit && (animal.image.credit || animal.image.license)) {
        credit.replaceChildren(...createAnimalCardCredit(animal.image).childNodes);
    }

    img.addEventListener("error", function () {
        figure.hidden = true;
    });
}
