
/* ==================================
   Wildlife Guardian
   Mobile Navigation
================================== */

document.addEventListener("DOMContentLoaded", function () {

    // Header gains a hairline and shadow once the page scrolls under it
    const header = document.querySelector(".site-header");

    if (header) {
        const updateHeader = function () {
            header.classList.toggle("is-scrolled", window.scrollY > 8);
        };

        updateHeader();
        window.addEventListener("scroll", updateHeader, { passive: true });
    }

    // Select menu elements
    const menuButton = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");

    // Stop if elements do not exist
    if (!menuButton || !navLinks) {
        return;
    }

    // Open or close mobile menu
    menuButton.addEventListener("click", function () {

        const isOpen = navLinks.classList.toggle("active");

        menuButton.setAttribute(
            "aria-expanded",
            String(isOpen)
        );

    });

    // Close menu after clicking a link
    const links = navLinks.querySelectorAll("a");

    links.forEach(function (link) {

        link.addEventListener("click", function () {

            navLinks.classList.remove("active");

            menuButton.setAttribute(
                "aria-expanded",
                "false"
            );

        });

    });

    // Close menu when switching to desktop view
    const desktopView = window.matchMedia("(min-width: 861px)");

    function resetMenu(event) {
        if (event.matches) {
            navLinks.classList.remove("active");
            menuButton.setAttribute("aria-expanded", "false");
        }
    }

    desktopView.addEventListener("change", resetMenu);

    // Close the open menu with Escape and return focus to the button
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && navLinks.classList.contains("active")) {
            navLinks.classList.remove("active");
            menuButton.setAttribute("aria-expanded", "false");
            menuButton.focus();
        }
    });

});
