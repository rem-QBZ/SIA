
/* =====================================================
   BARANGAYHUB - SUPABASE DOCUMENT GUIDE MANAGEMENT
   Admin: Add / Edit / Delete
   Staff: View only
===================================================== */

(function () {
    "use strict";

    if (typeof supabaseClient === "undefined") {
        console.error("Document Guides: Supabase is unavailable.");
        return;
    }

    const guideGrid = document.getElementById("documentGuideGrid");
    const guideSearch = document.getElementById("guideSearch");
    const guideEmptyState = document.getElementById("guideEmptyState");

    if (!guideGrid || !guideSearch || !guideEmptyState) {
        console.warn("Document Guide elements were not found.");
        return;
    }

    let guides = [];
    let isAdmin = false;
    let currentUserId = null;

    let editingGuideId = null;
    let guideModal = null;
    let guideForm = null;

    // -------------------------------------------------
    // CATEGORY
    // -------------------------------------------------

    function getCategory(guide) {
        const name = String(guide.name || "").toLowerCase();

        if (name.includes("business")) return "Business Documents";
        if (name.includes("certificate")) return "Certificates";
        if (name.includes("clearance")) return "Clearances";

        return "Other";
    }

    // -------------------------------------------------
    // BUILD GUIDE EDITOR
    // -------------------------------------------------

    function createEditor() {
        if (document.getElementById("bhGuideModal")) return;

        const style = document.createElement("style");

        style.textContent = `
            #bhGuideModal[hidden] {
                display: none !important;
            }

            #bhGuideModal {
                position: fixed;
                inset: 0;
                z-index: 10050;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                overflow-y: auto;
                background: rgba(15, 23, 42, 0.55);
            }

            .bh-guide-modal-card {
                width: 100%;
                max-width: 720px;
                max-height: 92vh;
                overflow-y: auto;
                padding: 28px;
                border-radius: 16px;
                background: #E8F0EE;
                box-shadow: 0 20px 60px rgba(0,0,0,.2);
            }

            .bh-guide-modal-card h2 {
                margin-bottom: 8px;
                color: #173b3b;
            }

            .bh-guide-modal-card .bh-guide-help {
                margin-bottom: 20px;
                color: #577877;
                font-size: 13px;
            }

            .bh-guide-modal-card .form-group {
                margin-bottom: 15px;
            }

            .bh-guide-modal-card input,
            .bh-guide-modal-card textarea {
                width: 100%;
                box-sizing: border-box;
                padding: 12px;
                border: 1px solid #b8cfcc;
                border-radius: 9px;
                background: #f7faf9;
                color: #173b3b;
                font: inherit;
            }

            .bh-guide-modal-card textarea {
                min-height: 110px;
                resize: vertical;
            }

            .bh-guide-modal-actions {
                display: flex;
                justify-content: flex-end;
                gap: 10px;
                margin-top: 20px;
            }

            .bh-guide-action {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                margin-top: 18px;
                padding-top: 14px;
                border-top: 1px solid #d5e2df;
            }

            .bh-guide-action button {
                padding: 9px 14px;
                border-radius: 8px;
                border: 1px solid #b8cfcc;
                background: white;
                color: #295255;
                cursor: pointer;
            }

            .bh-guide-action .bh-guide-delete {
                color: #b42318;
                border-color: #e6b8b5;
            }

            #bhGuideMessage {
                color: #b42318;
                font-size: 13px;
                margin-top: 12px;
            }

            #bhAddGuideButton {
                white-space: nowrap;
            }

            @media (max-width: 600px) {
                .bh-guide-modal-card {
                    padding: 20px;
                }

                .bh-guide-modal-actions {
                    flex-direction: column-reverse;
                }

                .bh-guide-modal-actions button {
                    width: 100%;
                }
            }
        `;

        document.head.appendChild(style);

        guideModal = document.createElement("div");
        guideModal.id = "bhGuideModal";
        guideModal.hidden = true;

        guideModal.innerHTML = `
            <div class="bh-guide-modal-card"
                 role="dialog"
                 aria-modal="true"
                 aria-labelledby="bhGuideModalTitle">

                <h2 id="bhGuideModalTitle">Add Document Guide</h2>

                <p class="bh-guide-help">
                    Enter the document information below.
                    For requirements and instructions, write one item per line.
                </p>

                <form id="bhGuideForm">

                    <div class="form-group">
                        <label for="bhGuideCode">Document Code</label>
                        <input id="bhGuideCode"
                               type="text"
                               maxlength="12"
                               placeholder="Example: BC"
                               required>
                    </div>

                    <div class="form-group">
                        <label for="bhGuideName">Document Name</label>
                        <input id="bhGuideName"
                               type="text"
                               placeholder="Enter document name"
                               required>
                    </div>

                    <div class="form-group">
                        <label for="bhGuidePurpose">Purpose</label>
                        <textarea id="bhGuidePurpose"
                                  placeholder="Explain the purpose of the document..."
                                  required></textarea>
                    </div>

                    <div class="form-group">
                        <label for="bhGuideRequirements">
                            Typical Requirements
                        </label>
                        <textarea id="bhGuideRequirements"
                                  placeholder="Valid identification&#10;Proof of residency&#10;Application form"></textarea>
                    </div>

                    <div class="form-group">
                        <label for="bhGuideSteps">Basic Instructions</label>
                        <textarea id="bhGuideSteps"
                                  placeholder="Visit the barangay office&#10;Submit the requirements&#10;Wait for verification"></textarea>
                    </div>

                    <div class="form-group">
                        <label for="bhGuideNote">Additional Notes</label>
                        <textarea id="bhGuideNote"
                                  placeholder="Optional additional information..."></textarea>
                    </div>

                    <p id="bhGuideMessage" aria-live="polite"></p>

                    <div class="bh-guide-modal-actions">
                        <button type="button"
                                class="secondary-action-button"
                                id="bhGuideCancel">
                            Cancel
                        </button>

                        <button type="submit"
                                class="primary-action-button"
                                id="bhGuideSave">
                            Save Guide
                        </button>
                    </div>

                </form>
            </div>
        `;

        document.body.appendChild(guideModal);

        guideForm = document.getElementById("bhGuideForm");

        document.getElementById("bhGuideCancel")
            .addEventListener("click", closeEditor);

        guideModal.addEventListener("click", function (event) {
            if (event.target === guideModal) closeEditor();
        });

        guideForm.addEventListener("submit", saveGuide);
    }

    // -------------------------------------------------
    // ADD ADMIN BUTTON
    // -------------------------------------------------

    function setupAdminButton() {
        if (!isAdmin) return;

        const header = document
            .getElementById("guidePage")
            ?.querySelector(".directory-header");

        if (!header || document.getElementById("bhAddGuideButton")) {
            return;
        }

        let toolbar = header.querySelector(".resident-toolbar");

        if (!toolbar) {
            toolbar = document.createElement("div");
            toolbar.className = "resident-toolbar";

            const searchBox = header.querySelector(".member-search-box");
            if (searchBox) toolbar.appendChild(searchBox);

            const filter = document.getElementById("guideCategoryFilter");
            if (filter) toolbar.appendChild(filter);

            header.appendChild(toolbar);
        }

        const button = document.createElement("button");

        button.type = "button";
        button.id = "bhAddGuideButton";
        button.className = "primary-action-button";
        button.textContent = "+ Add Guide";

        button.addEventListener("click", function () {
            openEditor(null);
        });

        toolbar.appendChild(button);
    }

    // -------------------------------------------------
    // OPEN / CLOSE EDITOR
    // -------------------------------------------------

    function openEditor(guide) {
        if (!isAdmin) return;

        editingGuideId = guide ? guide.id : null;

        document.getElementById("bhGuideModalTitle").textContent =
            guide ? "Edit Document Guide" : "Add Document Guide";

        document.getElementById("bhGuideCode").value =
            guide?.code || "";

        document.getElementById("bhGuideName").value =
            guide?.name || "";

        document.getElementById("bhGuidePurpose").value =
            guide?.purpose || "";

        document.getElementById("bhGuideRequirements").value =
            (guide?.requirements || []).join("\n");

        document.getElementById("bhGuideSteps").value =
            (guide?.steps || []).join("\n");

        document.getElementById("bhGuideNote").value =
            guide?.note || "";

        document.getElementById("bhGuideMessage").textContent = "";

        document.getElementById("bhGuideSave").disabled = false;

        guideModal.hidden = false;

        document.getElementById("bhGuideCode").focus();
    }

    function closeEditor() {
        if (!guideModal) return;

        guideModal.hidden = true;
        guideForm.reset();
        editingGuideId = null;
    }

    // -------------------------------------------------
    // SAVE GUIDE
    // -------------------------------------------------

    async function saveGuide(event) {
        event.preventDefault();

        if (!isAdmin) return;

        const saveButton = document.getElementById("bhGuideSave");
        const message = document.getElementById("bhGuideMessage");

        const requirements = document
            .getElementById("bhGuideRequirements")
            .value.split("\n")
            .map(item => item.trim())
            .filter(Boolean);

        const steps = document
            .getElementById("bhGuideSteps")
            .value.split("\n")
            .map(item => item.trim())
            .filter(Boolean);

        const guideData = {
            code: document.getElementById("bhGuideCode")
                .value.trim().toUpperCase(),

            name: document.getElementById("bhGuideName")
                .value.trim(),

            purpose: document.getElementById("bhGuidePurpose")
                .value.trim(),

            requirements,
            steps,

            note: document.getElementById("bhGuideNote")
                .value.trim(),

            updated_at: new Date().toISOString()
        };

        if (!guideData.code || !guideData.name || !guideData.purpose) {
            message.textContent = "Please complete the required fields.";
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        try {
            let result;

            if (editingGuideId) {
                result = await supabaseClient
                    .from("document_guides")
                    .update(guideData)
                    .eq("id", editingGuideId)
                    .select()
                    .single();

            } else {
                const highestNumber = guides.reduce(function (highest, item) {
                    const match = String(item.id).match(/^GUIDE-(\d+)$/);

                    return match
                        ? Math.max(highest, Number(match[1]))
                        : highest;
                }, 0);

                const newId =
                    "GUIDE-" + String(highestNumber + 1).padStart(3, "0");

                result = await supabaseClient
                    .from("document_guides")
                    .insert({
                        id: newId,
                        ...guideData,
                        created_by: currentUserId
                    })
                    .select()
                    .single();
            }

            if (result.error) throw result.error;

            await loadGuides();

            closeEditor();

        } catch (error) {
            console.error("Document guide save failed:", error);

            message.textContent =
                error.message || "Unable to save the document guide.";

        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Guide";
        }
    }

    // -------------------------------------------------
    // DELETE GUIDE
    // -------------------------------------------------

    async function deleteGuide(guide) {
        if (!isAdmin) return;

        const confirmed = window.confirm(
            "Delete " + guide.name + " from the Document Guide?"
        );

        if (!confirmed) return;

        try {
            const { error } = await supabaseClient
                .from("document_guides")
                .delete()
                .eq("id", guide.id);

            if (error) throw error;

            await loadGuides();

        } catch (error) {
            console.error("Document guide deletion failed:", error);

            alert(
                "Unable to delete this guide: " + error.message
            );
        }
    }

    // -------------------------------------------------
    // RENDER DATABASE GUIDES
    // -------------------------------------------------

    function renderGuides() {
        if (!guideGrid) return;

        const searchTerm =
            guideSearch.value.trim().toLowerCase();

        const categoryFilter =
            document.getElementById("guideCategoryFilter")?.value || "all";

        const filtered = guides.filter(function (guide) {
            const searchable = [
                guide.id,
                guide.code,
                guide.name,
                guide.purpose,
                guide.note,
                ...(guide.requirements || []),
                ...(guide.steps || [])
            ].join(" ").toLowerCase();

            const matchesSearch = searchable.includes(searchTerm);

            const matchesCategory =
                categoryFilter === "all" ||
                getCategory(guide) === categoryFilter;

            return matchesSearch && matchesCategory;
        });

        guideGrid.replaceChildren();

        const resultCount = document.getElementById("guideResultCount");

        if (resultCount) {
            resultCount.textContent =
                filtered.length + " document guide(s) found";
        }

        guideEmptyState.hidden = filtered.length > 0;
        guideGrid.hidden = filtered.length === 0;

        filtered.forEach(function (guide) {
            const card = document.createElement("article");
            card.className = "guide-card";

            const header = document.createElement("div");
            header.className = "guide-card-header";

            const icon = document.createElement("div");
            icon.className = "guide-icon";
            icon.textContent = guide.code;

            const heading = document.createElement("div");

            const title = document.createElement("h3");
            title.textContent = guide.name;

            const subtitle = document.createElement("p");
            subtitle.textContent = guide.id;

            heading.append(title, subtitle);
            header.append(icon, heading);
            card.appendChild(header);

            const category = document.createElement("span");
            category.className = "guide-category-label";
            category.textContent = getCategory(guide);
            card.appendChild(category);

            function addSection(titleText, content) {
                const sectionTitle = document.createElement("h4");
                sectionTitle.textContent = titleText;
                card.appendChild(sectionTitle);

                const paragraph = document.createElement("p");
                paragraph.textContent = content || "Not provided.";
                card.appendChild(paragraph);
            }

            addSection("Purpose", guide.purpose);

            const requirementsTitle = document.createElement("h4");
            requirementsTitle.textContent = "Typical Requirements";
            card.appendChild(requirementsTitle);

            const requirementsList = document.createElement("ul");

            (guide.requirements || []).forEach(function (item) {
                const li = document.createElement("li");
                li.textContent = item;
                requirementsList.appendChild(li);
            });

            card.appendChild(requirementsList);

            const stepsContainer = document.createElement("div");
            stepsContainer.className = "guide-steps";

            const stepsTitle = document.createElement("h4");
            stepsTitle.textContent = "Basic Instructions";
            stepsContainer.appendChild(stepsTitle);

            (guide.steps || []).forEach(function (step, index) {
                const paragraph = document.createElement("p");
                paragraph.textContent = (index + 1) + ". " + step;
                stepsContainer.appendChild(paragraph);
            });

            card.appendChild(stepsContainer);

            const note = document.createElement("div");
            note.className = "guide-note";
            note.textContent = guide.note || "No additional notes.";
            card.appendChild(note);

            if (isAdmin) {
                const actions = document.createElement("div");
                actions.className = "bh-guide-action";

                const editButton = document.createElement("button");
                editButton.type = "button";
                editButton.textContent = "Edit Guide";

                editButton.addEventListener("click", function () {
                    openEditor(guide);
                });

                const deleteButton = document.createElement("button");
                deleteButton.type = "button";
                deleteButton.className = "bh-guide-delete";
                deleteButton.textContent = "Delete Guide";

                deleteButton.addEventListener("click", function () {
                    deleteGuide(guide);
                });

                actions.append(editButton, deleteButton);
                card.appendChild(actions);
            }

            guideGrid.appendChild(card);
        });
    }

    // -------------------------------------------------
    // LOAD FROM SUPABASE
    // -------------------------------------------------

    async function loadGuides() {
        const { data, error } = await supabaseClient
            .from("document_guides")
            .select("id, code, name, purpose, requirements, steps, note")
            .order("name", { ascending: true });

        if (error) throw error;

        guides = data || [];
        renderGuides();
    }

    async function loadForUser(user) {
        try {
            currentUserId = user.id;

            const { data: profile, error: profileError } =
                await supabaseClient
                    .from("profiles")
                    .select("id, role, is_active")
                    .eq("id", user.id)
                    .maybeSingle();

            if (profileError) throw profileError;

            if (
                !profile ||
                profile.is_active !== true ||
                !["admin", "staff"].includes(profile.role)
            ) {
                return;
            }

            isAdmin = profile.role === "admin";

            createEditor();

            if (isAdmin) {
                setupAdminButton();
            }

            await loadGuides();

            console.log(
                "BarangayHub: Online Document Guides loaded:",
                guides.length
            );

        } catch (error) {
            console.error(
                "BarangayHub: Document Guide loading failed:",
                error
            );
        }
    }

    // -------------------------------------------------
    // SEARCH AND CATEGORY FILTERS
    // -------------------------------------------------

    guideSearch.addEventListener("input", renderGuides);

    document.addEventListener("change", function (event) {
        if (event.target.id === "guideCategoryFilter") {
            renderGuides();
        }
    });

    // -------------------------------------------------
    // AUTHENTICATION SESSION
    // -------------------------------------------------

    supabaseClient.auth.onAuthStateChange(function (event, session) {
        if (session?.user) {
            // Run outside the Supabase auth callback.
            setTimeout(function () {
                loadForUser(session.user);
            }, 0);
        } else {
            isAdmin = false;
            currentUserId = null;
            guides = [];

            const addButton =
                document.getElementById("bhAddGuideButton");

            if (addButton) addButton.remove();
        }
    });

    console.log("BarangayHub: Document Guide management installed.");

})();
