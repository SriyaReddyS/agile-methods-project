/* ==================================
   Wildlife Guardian
   Help Animals Near You: map
   ----------------------------------
   Shows the organizations currently listed
   by organization-cards.js on a Leaflet map
   (OpenStreetMap tiles). The card list stays
   the main, keyboard-complete view; the map
   is an extra way to see where places are.

   If Leaflet or the map tiles can't load,
   a message points visitors to the list.
================================== */

// Pittsburgh city center, and limits around Allegheny County.
const ORGANIZATION_MAP_CENTER = [40.4406, -79.9959];
const ORGANIZATION_MAP_BOUNDS = [[39.95, -80.75], [40.95, -79.3]];

const organizationMap = {
    map: null,
    pins: null,
    unavailable: false
};

function getOrganizationMapElements() {
    return {
        container: document.getElementById("organization-map"),
        status: document.getElementById("organization-map-status")
    };
}

function showOrganizationMapMessage(text) {
    const elements = getOrganizationMapElements();

    if (elements.status) {
        elements.status.textContent = text;
    }
}

function markOrganizationMapUnavailable() {
    const elements = getOrganizationMapElements();

    organizationMap.unavailable = true;

    if (elements.container) {
        elements.container.classList.add("organization-map--unavailable");
        elements.container.replaceChildren();
        const message = document.createElement("p");
        message.className = "organization-map-fallback";
        message.textContent = "Map unavailable right now. Use the list of organizations below.";
        elements.container.appendChild(message);
    }

    showOrganizationMapMessage("");
}

function initOrganizationMap() {
    if (organizationMap.map || organizationMap.unavailable) {
        return organizationMap.map;
    }

    const elements = getOrganizationMapElements();

    if (!elements.container) {
        return null;
    }

    if (typeof L === "undefined") {
        markOrganizationMapUnavailable();
        return null;
    }

    const map = L.map(elements.container, {
        center: ORGANIZATION_MAP_CENTER,
        zoom: 10,
        minZoom: 9,
        maxBounds: ORGANIZATION_MAP_BOUNDS,
        maxBoundsViscosity: 1,
        // Don't trap page scrolling; zoom with the +/- buttons or keyboard.
        scrollWheelZoom: false
    });

    let tileErrors = 0;

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).on("tileerror", function () {
        tileErrors += 1;
        if (tileErrors === 3) {
            showOrganizationMapMessage("Some map tiles didn't load. Pins are still shown, and every organization is in the list below.");
        }
    }).addTo(map);

    organizationMap.map = map;
    organizationMap.pins = L.layerGroup().addTo(map);

    return map;
}

// Popup content is built with DOM APIs (no HTML strings from data).
function createOrganizationPopup(entry) {
    const organization = entry.organization;
    const wrapper = document.createElement("div");
    wrapper.className = "organization-popup";

    const name = document.createElement("p");
    name.className = "organization-popup-name";
    name.textContent = organization.name;
    wrapper.appendChild(name);

    if (organization.address) {
        const address = document.createElement("p");
        address.textContent = organization.address + ", " + organization.city;
        wrapper.appendChild(address);
    }

    if (entry.distance !== null && entry.distance !== undefined) {
        const distance = document.createElement("p");
        distance.textContent = entry.distance.toFixed(1) + " miles away";
        wrapper.appendChild(distance);
    }

    const show = document.createElement("button");
    show.type = "button";
    show.className = "organization-popup-button";
    show.textContent = "Show details in list";
    show.addEventListener("click", function () {
        const card = document.getElementById("org-card-" + organization.id);
        if (card) {
            card.scrollIntoView({ behavior: "smooth", block: "center" });
            card.focus({ preventScroll: true });
        }
    });
    wrapper.appendChild(show);

    return wrapper;
}

function createOrganizationPin(latitude, longitude, label, className) {
    const marker = L.marker([latitude, longitude], {
        title: label,
        alt: label,
        keyboard: true,
        icon: L.divIcon({
            className: "organization-pin " + className,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
            popupAnchor: [0, -12]
        })
    });

    marker.on("add", function () {
        const element = marker.getElement();
        if (element) {
            element.setAttribute("role", "button");
            element.setAttribute("aria-label", label);
        }
    });

    return marker;
}

// entries: [{ organization, distance }] as listed by organization-cards.js.
// userLocation: { latitude, longitude, zip } or null.
function renderOrganizationMap(entries, userLocation) {
    const map = initOrganizationMap();

    if (!map) {
        return;
    }

    organizationMap.pins.clearLayers();

    const points = [];
    let unmapped = 0;

    entries.forEach(function (entry) {
        const organization = entry.organization;

        if (typeof organization.latitude !== "number" || typeof organization.longitude !== "number") {
            unmapped += 1;
            return;
        }

        const pin = createOrganizationPin(
            organization.latitude,
            organization.longitude,
            organization.name,
            "organization-pin--org"
        );
        // Padding keeps popups clear of the zoom buttons on small screens.
        pin.bindPopup(createOrganizationPopup(entry), { maxWidth: 240, autoPanPaddingTopLeft: [56, 16] });
        pin.addTo(organizationMap.pins);
        points.push([organization.latitude, organization.longitude]);
    });

    if (userLocation) {
        const label = "Your ZIP code" + (userLocation.zip ? " " + userLocation.zip : "") + " (approximate center)";
        createOrganizationPin(userLocation.latitude, userLocation.longitude, label, "organization-pin--you")
            .bindPopup(label)
            .addTo(organizationMap.pins);
        points.push([userLocation.latitude, userLocation.longitude]);
    }

    if (points.length) {
        map.fitBounds(points, { padding: [32, 32], maxZoom: 13 });
    } else {
        map.setView(ORGANIZATION_MAP_CENTER, 10);
    }

    const mapped = entries.length - unmapped;
    let summary = "Map shows " + mapped + (mapped === 1 ? " organization" : " organizations") + ".";
    if (unmapped) {
        summary += " " + unmapped + " without a street address " +
            (unmapped === 1 ? "is" : "are") + " in the list only.";
    }
    showOrganizationMapMessage(summary);
}
