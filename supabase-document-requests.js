/* =====================================================
   BARANGAYHUB - DOCUMENT REQUEST MANAGEMENT
   Document Guide is retained. Document Requests are added
   as the second tab under the same module.

   Workflow:
   Received -> Verified -> Prepared -> Approved -> Released
===================================================== */

(function () {
    "use strict";

    const page = document.getElementById("guidePage");
    if (!page) return;

    const header = page.querySelector(".directory-header");
    if (!header) return;

    const STORAGE_KEY = "barangayhub_document_requests_cache";
    const STATUS_FLOW = ["Received", "Verified", "Prepared", "Approved", "Released"];

    let requests = [];
    let currentRequestId = null;
    let cloudReady = false;
    let currentUserId = null;
    let loading = false;

    const $ = function (id) {
        return document.getElementById(id);
    };

    function createTabs() {
        if ($("documentManagementTabs")) return;

        const tabs = document.createElement("div");
        tabs.id = "documentManagementTabs";
        tabs.className = "document-management-tabs";
        tabs.setAttribute("role", "tablist");

        tabs.innerHTML = `
            <button
                type="button"
                class="document-management-tab active"
                id="documentGuideTabButton"
                data-document-tab="guide"
                role="tab"
                aria-selected="true"
                aria-controls="documentGuideTabPanel">
                Document Guide
            </button>
            <button
                type="button"
                class="document-management-tab"
                id="documentRequestsTabButton"
                data-document-tab="requests"
                role="tab"
                aria-selected="false"
                aria-controls="documentRequestsTabPanel">
                Document Requests
            </button>
        `;

        header.insertAdjacentElement("afterend", tabs);

        tabs.addEventListener("click", function (event) {
            const button = event.target.closest("[data-document-tab]");
            if (!button) return;
            switchDocumentTab(button.dataset.documentTab);
        });
    }

    function wrapExistingGuide() {
        if ($("documentGuideTabPanel")) return;

        const guidePanel = document.createElement("div");
        guidePanel.id = "documentGuideTabPanel";
        guidePanel.className = "document-management-tab-panel";
        guidePanel.setAttribute("role", "tabpanel");
        guidePanel.setAttribute("aria-labelledby", "documentGuideTabButton");

        const candidates = Array.from(page.children).filter(function (node) {
            return node.matches &&
                node.matches(
                    ".guide-notice, .guide-panel, #documentGuideGrid, " +
                    "#guideEmptyState, .guide-result-count"
                );
        });

        candidates.forEach(function (node) {
            guidePanel.appendChild(node);
        });

        page.insertBefore(guidePanel, $("documentManagementTabs").nextSibling);
    }

    function createRequestsPanel() {
        if ($("documentRequestsTabPanel")) return;

        const panel = document.createElement("section");
        panel.id = "documentRequestsTabPanel";
        panel.className = "document-management-tab-panel";
        panel.hidden = true;
        panel.setAttribute("role", "tabpanel");
        panel.setAttribute("aria-labelledby", "documentRequestsTabButton");

        panel.innerHTML = `
            <div class="panel document-requests-panel">
                <div class="panel-heading">
                    <div>
                        <h3>Document Requests</h3>
                        <p>Record, verify, prepare, approve, and release resident document requests.</p>
                    </div>
                    <button
                        type="button"
                        class="primary-action-button"
                        id="newDocumentRequestButton">
                        + New Request
                    </button>
                </div>

                <div class="document-request-toolbar">
                    <div class="member-search-box">
                        <input
                            type="search"
                            id="documentRequestSearch"
                            placeholder="Search request no., resident, or document...">
                    </div>
                    <select id="documentRequestStatusFilter" aria-label="Filter requests by status">
                        <option value="">All Statuses</option>
                        <option value="Received">Received</option>
                        <option value="Verified">Verified</option>
                        <option value="Prepared">Prepared</option>
                        <option value="Approved">Approved</option>
                        <option value="Released">Released</option>
                    </select>
                </div>

                <p id="documentRequestMessage" class="auth-status" aria-live="polite"></p>

                <div class="table-container">
                    <table class="directory-table document-request-table">
                        <thead>
                            <tr>
                                <th>Request No.</th>
                                <th>Resident</th>
                                <th>Document Type</th>
                                <th>Request Date</th>
                                <th>Fee</th>
                                <th>OR No.</th>
                                <th>Status</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody id="documentRequestTableBody"></tbody>
                    </table>
                </div>
            </div>
        `;

        page.appendChild(panel);
    }

    function createRequestModal() {
        if ($("documentRequestModal")) return;

        const modal = document.createElement("div");
        modal.className = "resident-modal";
        modal.id = "documentRequestModal";
        modal.hidden = true;

        modal.innerHTML = `
            <div class="resident-modal-backdrop" id="documentRequestModalBackdrop"></div>
            <div
                class="resident-modal-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="documentRequestModalTitle">
                <div class="resident-modal-header">
                    <div>
                        <span class="detail-label">DOCUMENT REQUEST</span>
                        <h3 id="documentRequestModalTitle">New Document Request</h3>
                    </div>
                    <button type="button" class="modal-close-button" id="closeDocumentRequestModal">×</button>
                </div>

                <form id="documentRequestForm">
                    <div class="resident-form-grid">
                        <div class="form-group full-width">
                            <label for="documentRequestResident">Resident</label>
                            <select id="documentRequestResident" required>
                                <option value="">Select a resident</option>
                            </select>
                        </div>

                        <div class="form-group full-width">
                            <label for="documentRequestType">Document Type</label>
                            <input
                                type="text"
                                id="documentRequestType"
                                list="documentRequestTypeSuggestions"
                                placeholder="Enter document type"
                                required>
                            <datalist id="documentRequestTypeSuggestions">
                                <option value="Barangay Clearance"></option>
                                <option value="Certificate of Residency"></option>
                                <option value="Certificate of Indigency"></option>
                                <option value="Barangay Business Clearance"></option>
                                <option value="Other"></option>
                            </datalist>
                        </div>

                        <div class="form-group full-width">
                            <label for="documentRequestPurpose">Purpose</label>
                            <textarea
                                id="documentRequestPurpose"
                                rows="3"
                                placeholder="Enter the purpose of the request"
                                required></textarea>
                        </div>

                        <div class="form-group">
                            <label for="documentRequestDate">Request Date</label>
                            <input type="date" id="documentRequestDate" required>
                        </div>

                        <div class="form-group">
                            <label for="documentRequestFee">Fee</label>
                            <input type="number" id="documentRequestFee" min="0" step="0.01" value="0">
                        </div>

                        <div class="form-group">
                            <label for="documentRequestOrNumber">OR Number <span>(if applicable)</span></label>
                            <input type="text" id="documentRequestOrNumber" placeholder="Optional">
                        </div>

                        <div class="form-group">
                            <label for="documentRequestNotes">Notes <span>(optional)</span></label>
                            <input type="text" id="documentRequestNotes" placeholder="Additional notes">
                        </div>
                    </div>

                    <p id="documentRequestFormMessage" class="auth-status" aria-live="polite"></p>

                    <div class="resident-form-actions">
                        <button type="button" class="secondary-action-button" id="cancelDocumentRequest">Cancel</button>
                        <button type="submit" class="primary-action-button" id="saveDocumentRequest">Save Request</button>
                    </div>
                </form>
            </div>
        `;

        page.appendChild(modal);
    }

    function createDetailsModal() {
        if ($("documentRequestDetailsModal")) return;

        const modal = document.createElement("div");
        modal.className = "resident-modal";
        modal.id = "documentRequestDetailsModal";
        modal.hidden = true;

        modal.innerHTML = `
            <div class="resident-modal-backdrop" id="documentRequestDetailsBackdrop"></div>
            <div
                class="resident-modal-card document-request-details-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="documentRequestDetailsTitle">
                <div class="resident-modal-header">
                    <div>
                        <span class="detail-label">REQUEST DETAILS</span>
                        <h3 id="documentRequestDetailsTitle">Document Request</h3>
                        <p id="documentRequestDetailsSubtitle"></p>
                    </div>
                    <button type="button" class="modal-close-button" id="closeDocumentRequestDetails">×</button>
                </div>

                <div id="documentRequestDetailsContent"></div>

                <div class="request-workflow-box" id="documentRequestWorkflowBox">
                    <div class="form-group">
                        <label for="documentRequestWorkflowNotes">Workflow / Approval Notes</label>
                        <textarea
                            id="documentRequestWorkflowNotes"
                            rows="2"
                            placeholder="Optional note for this status update"></textarea>
                    </div>
                    <button type="button" class="primary-action-button" id="advanceDocumentRequestButton">
                        Mark as Verified
                    </button>
                </div>

                <h4 class="request-history-title">Status History</h4>
                <div id="documentRequestHistory" class="request-history-list"></div>
            </div>
        `;

        page.appendChild(modal);
    }

    function switchDocumentTab(tabName) {
        const guideTab = $("documentGuideTabPanel");
        const requestsTab = $("documentRequestsTabPanel");
        const guideButton = $("documentGuideTabButton");
        const requestsButton = $("documentRequestsTabButton");

        if (!guideTab || !requestsTab) return;

        const showRequests = tabName === "requests";

        guideTab.hidden = showRequests;
        requestsTab.hidden = !showRequests;
        guideButton.classList.toggle("active", !showRequests);
        requestsButton.classList.toggle("active", showRequests);
        guideButton.setAttribute("aria-selected", String(!showRequests));
        requestsButton.setAttribute("aria-selected", String(showRequests));

        header.querySelectorAll(".member-search-box, .resident-toolbar").forEach(function (control) {
            control.hidden = showRequests;
        });

        if (showRequests) {
            refreshResidentOptions();
            renderRequests();
            if (!loading) loadRequests();
        }
    }

    function openModal(id) {
        const modal = $(id);
        if (!modal) return;
        modal.hidden = false;
        document.body.classList.add("modal-open");
    }

    function closeModal(id) {
        const modal = $(id);
        if (!modal) return;
        modal.hidden = true;

        if (
            $("documentRequestModal")?.hidden !== false &&
            $("documentRequestDetailsModal")?.hidden !== false
        ) {
            document.body.classList.remove("modal-open");
        }
    }

    function getTodayLocalDate() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    function formatDate(value) {
        if (!value) return "—";
        const date = new Date(value + (value.length === 10 ? "T00:00:00" : ""));
        return Number.isNaN(date.getTime())
            ? value
            : date.toLocaleDateString("en-PH", {
                year: "numeric",
                month: "short",
                day: "2-digit"
            });
    }

    function formatDateTime(value) {
        if (!value) return "—";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? value
            : date.toLocaleString("en-PH", {
                year: "numeric",
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            });
    }

    function formatCurrency(value) {
        const amount = Number(value || 0);
        return new Intl.NumberFormat("en-PH", {
            style: "currency",
            currency: "PHP"
        }).format(amount);
    }

    function refreshResidentOptions() {
        const select = $("documentRequestResident");
        if (!select || typeof residents === "undefined" || !Array.isArray(residents)) return;

        const selectedValue = select.value;
        select.innerHTML = '<option value="">Select a resident</option>';

        residents.forEach(function (resident) {
            const option = document.createElement("option");
            option.value = String(resident.id);
            option.textContent = `${resident.name} (${resident.id})`;
            select.appendChild(option);
        });

        select.value = selectedValue;
    }

    function readCache() {
        try {
            const cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            requests = Array.isArray(cached) ? cached : [];
        } catch (error) {
            requests = [];
        }
    }

    function saveCache() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
        } catch (error) {
            console.warn("Could not cache document requests locally.", error);
        }
    }

    function setMessage(message, isError) {
        const element = $("documentRequestMessage");
        if (!element) return;
        element.textContent = message || "";
        element.style.color = isError ? "#B42318" : "#16803C";
    }

    function statusBadge(status) {
        const span = document.createElement("span");
        span.className = `request-status-badge status-${String(status || "").toLowerCase()}`;
        span.textContent = status || "—";
        return span;
    }

    function renderRequests() {
        const body = $("documentRequestTableBody");
        if (!body) return;

        const search = ($("documentRequestSearch")?.value || "").trim().toLowerCase();
        const status = $("documentRequestStatusFilter")?.value || "";

        const filtered = requests.filter(function (request) {
            const matchesStatus = !status || request.status === status;
            const haystack = [
                request.request_number,
                request.resident_name,
                request.resident_id,
                request.document_type,
                request.or_number
            ].join(" ").toLowerCase();

            return matchesStatus && (!search || haystack.includes(search));
        });

        body.innerHTML = "";

        if (!filtered.length) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 8;
            cell.className = "request-empty-cell";
            cell.textContent = requests.length
                ? "No document requests match the current filter."
                : "No document requests recorded yet.";
            row.appendChild(cell);
            body.appendChild(row);
            return;
        }

        filtered.forEach(function (request) {
            const row = document.createElement("tr");

            const values = [
                request.request_number,
                `${request.resident_name}\n${request.resident_id}`,
                request.document_type,
                formatDate(request.request_date),
                formatCurrency(request.fee),
                request.or_number || "—"
            ];

            values.forEach(function (value, index) {
                const cell = document.createElement("td");
                cell.textContent = value;
                if (index === 1) cell.classList.add("request-resident-cell");
                row.appendChild(cell);
            });

            const statusCell = document.createElement("td");
            statusCell.appendChild(statusBadge(request.status));
            row.appendChild(statusCell);

            const actionCell = document.createElement("td");
            const button = document.createElement("button");
            button.type = "button";
            button.className = "secondary-action-button";
            button.textContent = "View";
            button.addEventListener("click", function () {
                openRequestDetails(request.id);
            });
            actionCell.appendChild(button);
            row.appendChild(actionCell);

            body.appendChild(row);
        });
    }

    async function getStaffSession() {
        if (typeof supabaseClient === "undefined" || !supabaseClient?.auth) {
            throw new Error("Supabase connection is not available.");
        }

        const { data, error } = await supabaseClient.auth.getSession();
        if (error) throw error;

        const user = data?.session?.user;
        if (!user) throw new Error("Please sign in to manage document requests.");

        const { data: profile, error: profileError } = await supabaseClient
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
            throw new Error("Only active barangay staff can manage document requests.");
        }

        currentUserId = user.id;
        cloudReady = true;
        return user;
    }

    async function loadRequests() {
        if (loading) return;
        loading = true;
        setMessage("Loading document requests...");

        try {
            await getStaffSession();

            const { data, error } = await supabaseClient
                .from("document_requests")
                .select("*")
                .order("request_date", { ascending: false })
                .order("created_at", { ascending: false });

            if (error) throw error;

            requests = Array.isArray(data) ? data : [];
            saveCache();
            renderRequests();
            setMessage("");
        } catch (error) {
            console.error("Document request load failed:", error);
            setMessage(error.message || "Unable to load document requests.", true);
        } finally {
            loading = false;
        }
    }

    function openNewRequest() {
        refreshResidentOptions();
        $("documentRequestForm")?.reset();
        $("documentRequestDate").value = getTodayLocalDate();
        $("documentRequestFee").value = "0";
        $("documentRequestFormMessage").textContent = "";
        $("documentRequestModalTitle").textContent = "New Document Request";
        openModal("documentRequestModal");
        setTimeout(function () {
            $("documentRequestResident")?.focus();
        }, 50);
    }

    async function submitRequest(event) {
        event.preventDefault();

        const formMessage = $("documentRequestFormMessage");
        const saveButton = $("saveDocumentRequest");
        const residentId = $("documentRequestResident").value;
        const documentType = $("documentRequestType").value.trim();
        const purpose = $("documentRequestPurpose").value.trim();
        const requestDate = $("documentRequestDate").value;
        const fee = Number($("documentRequestFee").value || 0);
        const orNumber = $("documentRequestOrNumber").value.trim();
        const notes = $("documentRequestNotes").value.trim();

        if (!residentId || !documentType || !purpose || !requestDate) {
            formMessage.textContent = "Please complete all required request information.";
            return;
        }

        if (typeof residents === "undefined" || !Array.isArray(residents)) {
            formMessage.textContent = "Resident records are not loaded yet.";
            return;
        }

        const resident = residents.find(function (item) {
            return String(item.id) === String(residentId);
        });

        if (!resident) {
            formMessage.textContent = "Please select a valid registered resident.";
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";
        formMessage.textContent = "";

        try {
            const user = await getStaffSession();

            const { data, error } = await supabaseClient
                .from("document_requests")
                .insert({
                    resident_id: String(resident.id),
                    resident_name: resident.name,
                    document_type: documentType,
                    purpose: purpose,
                    request_date: requestDate,
                    fee: fee,
                    or_number: orNumber || null,
                    notes: notes || null,
                    created_by: user.id,
                    created_by_name: user.email || "Staff"
                })
                .select("*")
                .single();

            if (error) throw error;

            requests = [data, ...requests];
            saveCache();
            renderRequests();
            closeModal("documentRequestModal");
            setMessage(`Request ${data.request_number} saved successfully.`);
        } catch (error) {
            console.error("Document request save failed:", error);
            formMessage.textContent = error.message || "Unable to save the document request.";
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Request";
        }
    }

    function detailItem(label, value) {
        const block = document.createElement("div");
        block.className = "detail-item";
        const labelElement = document.createElement("span");
        labelElement.textContent = label;
        const valueElement = document.createElement("strong");
        valueElement.textContent = value || "—";
        block.append(labelElement, valueElement);
        return block;
    }

    async function openRequestDetails(requestId) {
        const request = requests.find(function (item) {
            return String(item.id) === String(requestId);
        });
        if (!request) return;

        currentRequestId = request.id;
        $("documentRequestDetailsTitle").textContent = request.request_number;
        $("documentRequestDetailsSubtitle").textContent =
            `${request.resident_name} · ${request.document_type}`;

        const content = $("documentRequestDetailsContent");
        content.innerHTML = "";

        const grid = document.createElement("div");
        grid.className = "member-detail-grid";

        [
            ["Resident", `${request.resident_name} (${request.resident_id})`],
            ["Document Type", request.document_type],
            ["Purpose", request.purpose],
            ["Request Date", formatDate(request.request_date)],
            ["Fee", formatCurrency(request.fee)],
            ["OR Number", request.or_number || "Not applicable"],
            ["Current Status", request.status],
            ["Notes", request.notes],
            ["Approval Notes", request.approval_notes],
            ["Approved By", request.approved_by_name],
            ["Approved At", formatDateTime(request.approved_at)],
            ["Release Date", formatDate(request.release_date)],
            ["Released By", request.released_by_name],
            ["Released At", formatDateTime(request.released_at)]
        ].forEach(function (item) {
            grid.appendChild(detailItem(item[0], item[1]));
        });

        content.appendChild(grid);

        const workflowBox = $("documentRequestWorkflowBox");
        const workflowButton = $("advanceDocumentRequestButton");
        workflowBox.hidden = request.status === "Released";
        $("documentRequestWorkflowNotes").value = "";

        const nextStatus = STATUS_FLOW[STATUS_FLOW.indexOf(request.status) + 1];
        workflowButton.textContent = nextStatus
            ? `Mark as ${nextStatus}`
            : "Completed";
        workflowButton.disabled = !nextStatus;

        openModal("documentRequestDetailsModal");
        await loadRequestHistory(request.id);
    }

    async function loadRequestHistory(requestId) {
        const container = $("documentRequestHistory");
        container.innerHTML = "<p>Loading status history...</p>";

        try {
            const { data, error } = await supabaseClient
                .from("document_request_status_history")
                .select("*")
                .eq("request_id", requestId)
                .order("created_at", { ascending: true });

            if (error) throw error;

            container.innerHTML = "";

            if (!data || !data.length) {
                container.textContent = "No status history found.";
                return;
            }

            data.forEach(function (entry) {
                const item = document.createElement("div");
                item.className = "request-history-item";

                const heading = document.createElement("strong");
                heading.textContent = entry.from_status
                    ? `${entry.from_status} → ${entry.to_status}`
                    : entry.to_status;

                const meta = document.createElement("small");
                meta.textContent =
                    `${entry.changed_by_name || "Unknown staff"} · ` +
                    formatDateTime(entry.created_at);

                item.append(heading, meta);

                if (entry.notes) {
                    const notes = document.createElement("p");
                    notes.textContent = entry.notes;
                    item.appendChild(notes);
                }

                container.appendChild(item);
            });
        } catch (error) {
            console.error("Document request history load failed:", error);
            container.textContent = error.message || "Unable to load status history.";
        }
    }

    async function advanceRequestStatus() {
        const request = requests.find(function (item) {
            return String(item.id) === String(currentRequestId);
        });
        if (!request) return;

        const nextStatus = STATUS_FLOW[STATUS_FLOW.indexOf(request.status) + 1];
        if (!nextStatus) return;

        const button = $("advanceDocumentRequestButton");
        const notes = $("documentRequestWorkflowNotes").value.trim();

        button.disabled = true;
        button.textContent = "Updating...";

        try {
            const { data, error } = await supabaseClient.rpc(
                "bh_advance_document_request_status",
                {
                    p_request_id: request.id,
                    p_status: nextStatus,
                    p_notes: notes || null
                }
            );

            if (error) throw error;

            requests = requests.map(function (item) {
                return String(item.id) === String(data.id) ? data : item;
            });

            saveCache();
            renderRequests();
            await openRequestDetails(data.id);
            setMessage(`Request updated to ${data.status}.`);
        } catch (error) {
            console.error("Document request workflow update failed:", error);
            alert(error.message || "Unable to update the request status.");
        } finally {
            button.disabled = false;
            const current = requests.find(function (item) {
                return String(item.id) === String(currentRequestId);
            });
            const upcoming = current
                ? STATUS_FLOW[STATUS_FLOW.indexOf(current.status) + 1]
                : null;
            button.textContent = upcoming ? `Mark as ${upcoming}` : "Completed";
        }
    }

    function bindEvents() {
        $("newDocumentRequestButton")?.addEventListener("click", openNewRequest);
        $("documentRequestForm")?.addEventListener("submit", submitRequest);
        $("documentRequestSearch")?.addEventListener("input", renderRequests);
        $("documentRequestStatusFilter")?.addEventListener("change", renderRequests);

        $("closeDocumentRequestModal")?.addEventListener("click", function () {
            closeModal("documentRequestModal");
        });
        $("documentRequestModalBackdrop")?.addEventListener("click", function () {
            closeModal("documentRequestModal");
        });
        $("cancelDocumentRequest")?.addEventListener("click", function () {
            closeModal("documentRequestModal");
        });

        $("closeDocumentRequestDetails")?.addEventListener("click", function () {
            closeModal("documentRequestDetailsModal");
        });
        $("documentRequestDetailsBackdrop")?.addEventListener("click", function () {
            closeModal("documentRequestDetailsModal");
        });
        $("advanceDocumentRequestButton")?.addEventListener("click", advanceRequestStatus);

        document.addEventListener("keydown", function (event) {
            if (event.key !== "Escape") return;
            closeModal("documentRequestModal");
            closeModal("documentRequestDetailsModal");
        });
    }

    function initialize() {
        createTabs();
        wrapExistingGuide();
        createRequestsPanel();
        createRequestModal();
        createDetailsModal();
        bindEvents();
        readCache();
        refreshResidentOptions();
        renderRequests();
        loadRequests();

        window.bhLoadDocumentRequests = loadRequests;
        window.bhOpenDocumentRequestsTab = function () {
            switchDocumentTab("requests");
        };

        console.log("BarangayHub: Document Request Management loaded.");
    }

    initialize();
})();