// Display Pittsburgh organizations on the homepage


const ORGANIZATION_CATEGORY_NAMES = {
    wildlife_rehabilitation: "Wildlife Rehabilitation",
    animal_shelter: "Animal Shelter",
    municipal_animal_services: "Animal Services",
    conservation_education: "Conservation Education",
    habitat_conservation: "Habitat Conservation"
};

// Small inline icons (decorative; the text beside them carries the meaning).
const ORGANIZATION_ICONS = {
    pin: "M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
    external: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"
};

function createOrganizationIcon(name, className) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    const path = document.createElementNS(svgNS, "path");

    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    if (className) {
        svg.setAttribute("class", className);
    }

    path.setAttribute("d", ORGANIZATION_ICONS[name]);
    svg.appendChild(path);

    return svg;
}

function createOrganizationText(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) {
        element.className = className;
    }
    if (text) {
        element.textContent = text;
    }
    return element;
}

// Icon + visually hidden label ("Address:") + value, so screen readers keep the label.
function createOrganizationMetaItem(icon, label, value, className) {
    const item = createOrganizationText("li", className);
    const text = createOrganizationText("span");

    item.appendChild(createOrganizationIcon(icon, "organization-icon"));
    text.appendChild(createOrganizationText("span", "visually-hidden", label + ": "));
    text.appendChild(document.createTextNode(value));
    item.appendChild(text);

    return item;
}

function createOrganizationCard(organization, distance = null) {
    const card = createOrganizationText("article", "organization-card");

    // Category chip, plus distance when a ZIP search is active
    const top = createOrganizationText("div", "organization-card-top");
    top.appendChild(createOrganizationText(
        "span",
        "organization-category",
        ORGANIZATION_CATEGORY_NAMES[organization.category] || organization.category
    ));

    if (distance !== null) {
        top.appendChild(createOrganizationText(
            "p",
            "organization-distance",
            distance.toFixed(1) + " miles away"
        ));
    }

    card.appendChild(top);
    card.appendChild(createOrganizationText("h3", null, organization.name));
    card.appendChild(createOrganizationText("p", "organization-description", organization.description));

    // Address and phone
    const meta = createOrganizationText("ul", "organization-meta");

    if (organization.address) {
        meta.appendChild(createOrganizationMetaItem(
            "pin",
            "Address",
            organization.address + ", " + organization.city + ", " +
                organization.state + " " + organization.zip,
            "organization-address"
        ));
    }

    if (organization.phone) {
        meta.appendChild(createOrganizationMetaItem(
            "phone", "Phone", organization.phone, "organization-phone"
        ));
    }

    if (meta.children.length) {
        card.appendChild(meta);
    }

    // Visitor notes
    if (organization.visitor_notes) {
        const notes = createOrganizationText("p", "organization-notes");
        notes.appendChild(createOrganizationText("strong", null, "Before you visit: "));
        notes.appendChild(document.createTextNode(organization.visitor_notes));
        card.appendChild(notes);
    }

    // Website (opens in a new tab, said in the accessible name)
    const link = createOrganizationText("a", "organization-website", "Visit website");
    link.href = organization.website;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.appendChild(createOrganizationText(
        "span", "visually-hidden", " of " + organization.name + " (opens in a new tab)"
    ));
    link.appendChild(createOrganizationIcon("external"));
    card.appendChild(link);

    return card;
}

// One message in place of the cards (empty result, bad ZIP, lookup error).
function showOrganizationMessage(container, text, isError) {
    container.removeAttribute("aria-busy");
    container.replaceChildren(createOrganizationText(
        "p",
        "organization-empty" + (isError ? " organization-empty--error" : ""),
        text
    ));
}

// Placeholder cards while a ZIP lookup is running.
function showOrganizationSkeleton(container) {
    const skeletons = [];
    for (let i = 0; i < 4; i += 1) {
        const block = createOrganizationText("div", "skeleton-card");
        block.setAttribute("aria-hidden", "true");
        skeletons.push(block);
    }
    container.setAttribute("aria-busy", "true");
    container.replaceChildren(...skeletons);
}

function renderOrganizationCards(organizations, container, userLocation = null) {
    container.removeAttribute("aria-busy");

    if (organizations.length === 0) {
        showOrganizationMessage(container, "No organizations match your search. Try another category or a wider distance.");
        return;
    }

    const cards = organizations.map(function (organization) {
        let distance = null;

        if (userLocation &&
            typeof organization.latitude === "number" &&
            typeof organization.longitude === "number") {

            distance = calculateDistance(
                userLocation.latitude,
                userLocation.longitude,
                organization.latitude,
                organization.longitude
            );
        }

        return createOrganizationCard(organization, distance);
    });

    container.replaceChildren(...cards);
}

// Category pills: a quicker visual control that drives the existing <select>,
// which stays the single source of truth (and the no-JS fallback).
function createCategoryChips(select) {
    if (!select || !select.parentNode) {
        return null;
    }

    const group = createOrganizationText("div", "category-chips");
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", "organization-category-label");

    Array.from(select.options).forEach(function (option) {
        const chip = createOrganizationText("button", "chip", option.value === "all" ? "All" : option.textContent);
        chip.type = "button";
        chip.setAttribute("data-value", option.value);
        chip.addEventListener("click", function () {
            select.value = option.value;
            select.dispatchEvent(new Event("change"));
        });
        group.appendChild(chip);
    });

    // The label now names the chip group; hide the duplicate select.
    const label = document.getElementById("organization-category-label");
    if (label) {
        const span = createOrganizationText("span", "field-group-label", label.textContent.trim());
        span.id = label.id;
        label.replaceWith(span);
    }
    select.hidden = true;
    select.parentNode.appendChild(group);

    return function syncChips() {
        group.querySelectorAll(".chip").forEach(function (chip) {
            chip.setAttribute("aria-pressed", String(chip.getAttribute("data-value") === select.value));
        });
    };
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


const ZIP_COORDINATES = {
    "15213": {
        latitude: 40.444042,
        longitude: -79.955249
    }
};

function getZipCoordinates(zipCode) {
    return ZIP_COORDINATES[zipCode] || null;
}



async function getZipCoordinatesOnline(zipCode) {
    // Check local data first
    const localCoordinates = getZipCoordinates(zipCode);

    if (localCoordinates) {
        return {
            status: "success",
            coordinates: localCoordinates
        };
    }

    try {
        const response = await fetch(
            "https://api.zippopotam.us/us/" + zipCode
        );

        // ZIP Code does not exist
        if (response.status === 404) {
            return { status: "not_found" };
        }

        // Other API errors
        if (!response.ok) {
            return { status: "network_error" };
        }

        const data = await response.json();
        const place = data.places && data.places[0];

        // Check if valid coordinates were returned
        if (!place) {
            return { status: "data_error" };
        }

        const coordinates = {
            latitude: Number(place.latitude),
            longitude: Number(place.longitude)
        };

        if (!Number.isFinite(coordinates.latitude) ||
            !Number.isFinite(coordinates.longitude) ||
            Math.abs(coordinates.latitude) > 90 ||
            Math.abs(coordinates.longitude) > 180) {
            return { status: "data_error" };
        }

        // Cache successful results
        ZIP_COORDINATES[zipCode] = coordinates;

        return {
            status: "success",
            coordinates: coordinates
        };

    } catch (error) {
        console.error("ZIP Code lookup failed:", error);
        return { status: "network_error" };
    }
}

document.addEventListener("DOMContentLoaded", function () {
    const container = document.getElementById("organization-grid");
    const searchInput = document.getElementById("organization-search");
    const categoryFilter = document.getElementById("organization-category");

    const zipInput = document.getElementById("organization-zip");
    const distanceFilter = document.getElementById("organization-distance");
    const resetButton = document.getElementById("reset-organization-filters");
    const resultsCount = document.getElementById("organization-results-count");

    if (container && typeof ORGANIZATIONS !== "undefined") {
        let searchVersion = 0;
        const syncChips = createCategoryChips(categoryFilter);

        function setResultsCount(text) {
            if (resultsCount) {
                resultsCount.textContent = text;
            }
        }

        async function updateOrganizationCards() {
            const currentVersion = ++searchVersion;
            if (syncChips) {
                syncChips();
            }
            const keyword = searchInput ? searchInput.value.toLowerCase().trim() : "";
            const selectedCategory = categoryFilter ? categoryFilter.value : "all";

            // New ZIP Code and Distance filters
            const zipCode = zipInput ? zipInput.value.trim() : "";
            const selectedDistance = distanceFilter ? distanceFilter.value : "all";

            let userLocation = null;
            let maxDistance = null;

 
            // Only use distance filtering when a radius is selected
            if (selectedDistance !== "all") {

                if (!/^\d{5}$/.test(zipCode)) {
                    showOrganizationMessage(container, "Enter a 5-digit ZIP code to search by distance.");
                    setResultsCount("");
                    return;
                }



                // Show loading message when API lookup is needed
                if (!getZipCoordinates(zipCode)) {
                    showOrganizationSkeleton(container);
                    setResultsCount("Finding nearby organizations…");
                }

                // Look up ZIP Code
                const result = await getZipCoordinatesOnline(zipCode);

                // Ignore outdated searches
                if (currentVersion !== searchVersion) {
                    return;
                }

                // Handle lookup errors
                if (result.status !== "success") {
                    let errorMessage = "";

                    if (result.status === "not_found") {
                        errorMessage =
                            "ZIP Code not found. Please check and try again.";
                    } else if (result.status === "network_error") {
                        errorMessage =
                            "Unable to connect. Please try again later.";
                    } else {
                        errorMessage =
                            "Unable to retrieve location data. Please try again.";
                    }

                    showOrganizationMessage(container, errorMessage, true);
                    setResultsCount("");

                    return;
                }

                // Save coordinates for distance filtering
                userLocation = result.coordinates;

                maxDistance = Number(selectedDistance);
            }


            // Keep original keyword and category filtering
            let filteredOrganizations = ORGANIZATIONS.filter(function (organization) {
                const matchesName = organization.name.toLowerCase().includes(keyword);

                const matchesServices = organization.services.some(function (service) {
                    return service.toLowerCase().includes(keyword);
                });

                const matchesCategory = selectedCategory === "all" ||
                    organization.category === selectedCategory;

                return (matchesName || matchesServices) && matchesCategory;
            });

            // Filter by straight-line distance
            if (userLocation && maxDistance !== null) {
                filteredOrganizations = filteredOrganizations.filter(function (organization) {
                    if (typeof organization.latitude !== "number" ||
                        typeof organization.longitude !== "number") {
                        return false;
                    }

                    const distance = calculateDistance(
                        userLocation.latitude,
                        userLocation.longitude,
                        organization.latitude,
                        organization.longitude
                    );

                    return distance <= maxDistance;
                });

                // Sort organizations from nearest to farthest
                filteredOrganizations.sort(function (a, b) {
                    const distanceA = calculateDistance(
                        userLocation.latitude,
                        userLocation.longitude,
                        a.latitude,
                        a.longitude
                    );

                    const distanceB = calculateDistance(
                        userLocation.latitude,
                        userLocation.longitude,
                        b.latitude,
                        b.longitude
                    );

                    return distanceA - distanceB;
                });
            }

            renderOrganizationCards(filteredOrganizations, container, userLocation);

            const total = filteredOrganizations.length;
            setResultsCount(
                total === 0 ? "No organizations found" :
                "Showing " + total + (total === 1 ? " organization" : " organizations") +
                (userLocation ? " within " + maxDistance + " miles of " + zipCode + ", nearest first" : "")
            );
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

                updateOrganizationCards();
            });
        }

    }
});