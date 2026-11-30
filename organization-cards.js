// Display Pittsburgh organizations on the homepage

// Labels for the ways visitors can get involved (organization.involvement).
const INVOLVEMENT_LABELS = {
    volunteer: "Volunteer",
    foster: "Foster",
    donate: "Donate"
};


function createOrganizationCard(organization, distance = null) {
    const card = document.createElement("div");
    card.className = "organization-card";
    // Target for the map's "Show details in list" button.
    card.id = "org-card-" + organization.id;
    card.tabIndex = -1;

    const title = document.createElement("h3");
    title.textContent = organization.name;
    card.appendChild(title);

    // Organization category
    const category = document.createElement("span");
    category.className = "organization-category";

    const categoryNames = {
        wildlife_rehabilitation: "Wildlife Rehabilitation",
        animal_shelter: "Animal Shelter",
        municipal_animal_services: "Animal Services",
        conservation_education: "Conservation Education",
        habitat_conservation: "Habitat Conservation"
    };

    category.textContent = categoryNames[organization.category] || organization.category;
    card.appendChild(category);

    // Description
    const description = document.createElement("p");
    description.textContent = organization.description;
    card.appendChild(description);

    // Address
    if (organization.address) {
        const address = document.createElement("p");
        address.className = "organization-address";
        address.textContent = "Address: " + organization.address + ", " +
            organization.city + ", " + organization.state + " " + organization.zip;
        card.appendChild(address);
    }

    // Show distance when location search is active
    if (distance !== null) {
        const distanceText = document.createElement("p");
        distanceText.className = "organization-distance";
        distanceText.textContent = distance.toFixed(1) + " miles away";
        card.appendChild(distanceText);
    }


    // Phone
    if (organization.phone) {
        const phone = document.createElement("p");
        phone.className = "organization-phone";
        phone.textContent = "Phone: " + organization.phone;
        card.appendChild(phone);
    }

    // Ways to get involved: each link goes to the org's own page for it.
    const involvement = organization.involvement || {};
    const involvementKeys = Object.keys(INVOLVEMENT_LABELS).filter(function (key) {
        return involvement[key];
    });

    if (involvementKeys.length > 0) {
        const list = document.createElement("ul");
        list.className = "organization-involvement";
        list.setAttribute("aria-label", "Ways to get involved with " + organization.name);

        involvementKeys.forEach(function (key) {
            const item = document.createElement("li");
            const link = document.createElement("a");
            link.href = involvement[key];
            link.textContent = INVOLVEMENT_LABELS[key];
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            item.appendChild(link);
            list.appendChild(item);
        });

        card.appendChild(list);
    }

    // Visitor notes
    if (organization.visitor_notes) {
        const notes = document.createElement("p");
        notes.className = "organization-notes";
        notes.textContent = "Before You Visit: " + organization.visitor_notes;
        card.appendChild(notes);
    }

    // Website
    const link = document.createElement("a");
    link.className = "organization-website";
    link.href = organization.website;
    link.textContent = "Visit Website";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    card.appendChild(link);

    return card;
}


// entries: [{ organization, distance }] where distance is null without a ZIP.
function renderOrganizationCards(entries, container) {
    container.replaceChildren();

    if (entries.length === 0) {
        showOrganizationMessage(container, "No organizations match your search.");
        return;
    }

    entries.forEach(function (entry) {
        container.appendChild(createOrganizationCard(entry.organization, entry.distance));
    });
}


function showOrganizationMessage(container, text) {
    const message = document.createElement("p");
    message.className = "organization-empty";
    message.textContent = text;
    container.replaceChildren(message);
}


function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 3958.8; // Earth's radius in miles

    // Convert degrees to radians
    const toRadians = Math.PI / 180;

    const latDiff = (lat2 - lat1) * toRadians;
    const lonDiff = (lon2 - lon1) * toRadians;

    const a =
        Math.sin(latDiff / 2) ** 2 +
        Math.cos(lat1 * toRadians) *
        Math.cos(lat2 * toRadians) *
        Math.sin(lonDiff / 2) ** 2;

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}


// Pittsburgh-area (Allegheny County) ZIP centroids from pittsburgh-zip-data.js.
// Returns null for any ZIP outside that area.
function getZipCoordinates(zipCode) {
    if (typeof PITTSBURGH_ZIP_COORDINATES === "undefined") {
        return null;
    }

    return Object.prototype.hasOwnProperty.call(PITTSBURGH_ZIP_COORDINATES, zipCode)
        ? PITTSBURGH_ZIP_COORDINATES[zipCode]
        : null;
}


function hasCoordinates(organization) {
    return typeof organization.latitude === "number" &&
        typeof organization.longitude === "number";
}


document.addEventListener("DOMContentLoaded", function () {
    const container = document.getElementById("organization-grid");
    const searchInput = document.getElementById("organization-search");
    const categoryFilter = document.getElementById("organization-category");
    const zipInput = document.getElementById("organization-zip");
    const distanceFilter = document.getElementById("organization-distance");
    const involvementInputs = Array.from(
        document.querySelectorAll("input[name='organization-involvement']")
    );
    const resetButton = document.getElementById("reset-organization-filters");

    if (!container || typeof ORGANIZATIONS === "undefined") {
        return;
    }

    function updateOrganizationCards() {
        const keyword = searchInput ? searchInput.value.toLowerCase().trim() : "";
        const selectedCategory = categoryFilter ? categoryFilter.value : "all";
        const zipCode = zipInput ? zipInput.value.trim() : "";
        const selectedDistance = distanceFilter ? distanceFilter.value : "all";
        const wantedInvolvement = involvementInputs
            .filter(function (input) { return input.checked; })
            .map(function (input) { return input.value; });

        // A ZIP is needed for a radius; without a radius it is optional
        // and only adds distances and nearest-first sorting.
        let userLocation = null;

        if (zipCode !== "" || selectedDistance !== "all") {
            if (!/^\d{5}$/.test(zipCode)) {
                // Wait until five digits are typed before complaining.
                if (selectedDistance !== "all" || zipCode.length >= 5) {
                    showOrganizationMessage(container, "Please enter a valid 5-digit ZIP code.");
                    return;
                }
            } else {
                userLocation = getZipCoordinates(zipCode);

                if (!userLocation) {
                    showOrganizationMessage(container,
                        "Enter a Pittsburgh-area (Allegheny County) ZIP code. " +
                        "This directory only covers the Pittsburgh area.");
                    return;
                }
            }
        }

        const maxDistance = userLocation && selectedDistance !== "all"
            ? Number(selectedDistance)
            : null;

        let entries = ORGANIZATIONS.filter(function (organization) {
            const matchesName = organization.name.toLowerCase().includes(keyword);

            const matchesServices = organization.services.some(function (service) {
                return service.toLowerCase().includes(keyword);
            });

            const matchesCategory = selectedCategory === "all" ||
                organization.category === selectedCategory;

            const involvement = organization.involvement || {};
            const matchesInvolvement = wantedInvolvement.every(function (key) {
                return Boolean(involvement[key]);
            });

            return (matchesName || matchesServices) && matchesCategory && matchesInvolvement;
        }).map(function (organization) {
            const distance = userLocation && hasCoordinates(organization)
                ? calculateDistance(
                    userLocation.latitude,
                    userLocation.longitude,
                    organization.latitude,
                    organization.longitude
                )
                : null;

            return { organization: organization, distance: distance };
        });

        if (userLocation) {
            // Filter by straight-line distance when a radius is chosen.
            if (maxDistance !== null) {
                entries = entries.filter(function (entry) {
                    return entry.distance !== null && entry.distance <= maxDistance;
                });
            }

            // Nearest first; organizations without coordinates go last.
            entries.sort(function (a, b) {
                if (a.distance === null) return 1;
                if (b.distance === null) return -1;
                return a.distance - b.distance;
            });
        }

        renderOrganizationCards(entries, container);

        // Keep the map (organization-map.js) in step with the list.
        if (typeof renderOrganizationMap === "function") {
            renderOrganizationMap(entries, userLocation
                ? { latitude: userLocation.latitude, longitude: userLocation.longitude, zip: zipCode }
                : null);
        }
    }

    updateOrganizationCards();

    if (searchInput) {
        searchInput.addEventListener("input", updateOrganizationCards);
    }

    if (categoryFilter) {
        categoryFilter.addEventListener("change", updateOrganizationCards);
    }

    if (zipInput) {
        zipInput.addEventListener("input", updateOrganizationCards);
    }

    if (distanceFilter) {
        distanceFilter.addEventListener("change", updateOrganizationCards);
    }

    involvementInputs.forEach(function (input) {
        input.addEventListener("change", updateOrganizationCards);
    });

    if (resetButton) {
        resetButton.addEventListener("click", function () {
            if (searchInput) {
                searchInput.value = "";
            }

            if (categoryFilter) {
                categoryFilter.value = "all";
            }

            if (zipInput) {
                zipInput.value = "";
            }

            if (distanceFilter) {
                distanceFilter.value = "all";
            }

            involvementInputs.forEach(function (input) {
                input.checked = false;
            });

            updateOrganizationCards();
        });
    }
});
