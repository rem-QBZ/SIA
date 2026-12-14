
/* =====================================================
   BARANGAYHUB - RESIDENT AUTOCOMPLETE SEARCH
   Search and select residents by name or ID
===================================================== */

(function () {
    "use strict";

    const residentSelect = document.getElementById(
        "documentResidentInput"
    );

    if (!residentSelect) {
        console.warn("Resident dropdown was not found.");
        return;
    }

    const formGroup = residentSelect.closest(".form-group");

    if (!formGroup) {
        console.warn("Resident form group was not found.");
        return;
    }

    // Prevent duplicate initialization.
    if (document.getElementById("documentResidentSearch")) {
        return;
    }

    // Hide the original label and dropdown.
    const originalLabel = formGroup.querySelector(
        'label[for="documentResidentInput"]'
    );

    if (originalLabel) {
        originalLabel.hidden = true;
    }

    residentSelect.hidden = true;
    residentSelect.required = false;

    // Keep the original select as the actual saved resident ID.
    const wrapper = document.createElement("div");
    wrapper.className = "bh-resident-autocomplete";

    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.id = "documentResidentSearch";
    searchInput.className = "bh-resident-search-input";
    searchInput.placeholder = "Search resident name or ID...";
    searchInput.autocomplete = "off";
    searchInput.setAttribute("role", "combobox");
    searchInput.setAttribute("aria-autocomplete", "list");
    searchInput.setAttribute("aria-expanded", "false");
    searchInput.setAttribute(
        "aria-controls",
        "documentResidentSuggestions"
    );

    const suggestions = document.createElement("div");
    suggestions.id = "documentResidentSuggestions";
    suggestions.className = "bh-resident-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.hidden = true;

    const selectedMessage = document.createElement("small");
    selectedMessage.className = "bh-resident-selected";
    selectedMessage.hidden = true;

    wrapper.appendChild(searchInput);
    wrapper.appendChild(suggestions);
    wrapper.appendChild(selectedMessage);

    residentSelect.parentNode.insertBefore(
        wrapper,
        residentSelect
    );

    // Search styling.
    const style = document.createElement("style");

    style.textContent = `
        .bh-resident-autocomplete {
            position: relative;
            width: 100%;
        }

        .bh-resident-search-input {
            display: block;
            width: 100%;
            box-sizing: border-box;
            padding: 15px;
            border: 1px solid #b8cfcc;
            border-radius: 10px;
            background: #f1f5f7;
            color: #173b3b;
            font: inherit;
        }

        .bh-resident-search-input:focus {
            outline: none;
            border-color: #315f62;
            box-shadow: 0 0 0 3px rgba(49, 95, 98, 0.12);
        }

        .bh-resident-suggestions {
            position: absolute;
            top: calc(100% + 6px);
            left: 0;
            right: 0;
            z-index: 9999;
            max-height: 230px;
            overflow-y: auto;
            background: white;
            border: 1px solid #d5e2df;
            border-radius: 10px;
            box-shadow: 0 8px 22px rgba(0, 0, 0, 0.13);
        }

        .bh-resident-suggestions[hidden] {
            display: none !important;
        }

        .bh-resident-suggestion {
            display: block;
            width: 100%;
            padding: 13px 15px;
            border: none;
            border-bottom: 1px solid #edf1f0;
            background: white;
            color: #173b3b;
            font: inherit;
            text-align: left;
            cursor: pointer;
        }

        .bh-resident-suggestion:hover,
        .bh-resident-suggestion:focus {
            background: #e8f2f0;
            outline: none;
        }

        .bh-resident-suggestion:last-child {
            border-bottom: none;
        }

        .bh-resident-no-results {
            padding: 14px;
            color: #dc2626;
            font-size: 13px;
        }

        .bh-resident-selected {
            display: block;
            margin-top: 8px;
            color: #16803c;
            font-size: 13px;
        }

        .bh-resident-selected[hidden] {
            display: none !important;
        }
    `;

    document.head.appendChild(style);

    function hideSuggestions() {
        suggestions.hidden = true;
        searchInput.setAttribute("aria-expanded", "false");
    }

    function renderSuggestions() {
        const query = searchInput.value
            .trim()
            .toLowerCase();

        suggestions.replaceChildren();
        selectedMessage.hidden = true;

        if (!query) {
            hideSuggestions();
            return;
        }

        const matchingOptions = Array.from(
            residentSelect.options
        ).filter(function (option) {
            if (!option.value) return false;

            const searchableText = (
                option.textContent + " " + option.value
            ).toLowerCase();

            return searchableText.includes(query);
        });

        if (matchingOptions.length === 0) {
            const empty = document.createElement("div");

            empty.className = "bh-resident-no-results";
            empty.textContent = "No matching residents found.";

            suggestions.appendChild(empty);
        } else {
            matchingOptions.slice(0, 10).forEach(function (option) {
                const button = document.createElement("button");

                button.type = "button";
                button.className = "bh-resident-suggestion";
                button.setAttribute("role", "option");
                button.textContent = option.textContent;

                button.addEventListener("click", function () {
                    // Save the resident ID in the original select.
                    residentSelect.value = option.value;

                    // Display the selected resident's name.
                    searchInput.value = option.textContent;

                    selectedMessage.textContent =
                        "Selected resident: " + option.textContent;

                    selectedMessage.hidden = false;

                    hideSuggestions();

                    console.log(
                        "BarangayHub: Resident selected:",
                        option.value
                    );
                });

                suggestions.appendChild(button);
            });
        }

        suggestions.hidden = false;
        searchInput.setAttribute("aria-expanded", "true");
    }

    // Search as the user types.
    searchInput.addEventListener("input", function () {
        // Clear the old selection when the user changes the text.
        residentSelect.value = "";
        selectedMessage.hidden = true;

        renderSuggestions();
    });

    searchInput.addEventListener("focus", renderSuggestions);

    searchInput.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            hideSuggestions();
        }
    });

    // Close suggestions when clicking outside.
    document.addEventListener("click", function (event) {
        if (!wrapper.contains(event.target)) {
            hideSuggestions();
        }
    });

    // Keep the search display synchronized when the original
    // resident dropdown is rebuilt by the existing application.
    const observer = new MutationObserver(function () {
        if (residentSelect.value) {
            const selectedOption =
                residentSelect.selectedOptions[0];

            if (selectedOption) {
                searchInput.value = selectedOption.textContent;
            }
        } else if (document.activeElement !== searchInput) {
            searchInput.value = "";
        }

        selectedMessage.hidden = true;
        hideSuggestions();
    });

    observer.observe(residentSelect, {
        childList: true
    });

    console.log(
        "BarangayHub: Resident autocomplete search loaded."
    );

})();
