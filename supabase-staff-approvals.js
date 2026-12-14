
/* =====================================================
   BARANGAYHUB - STAFF APPROVAL INTEGRATION
   Supabase Staff Registration Management
===================================================== */

(function () {
    "use strict";

    const navButton = document.getElementById(
        "staffApprovalNavButton"
    );

    const tableBody = document.getElementById(
        "staffApprovalTableBody"
    );

    const requestCount = document.getElementById(
        "staffApprovalCount"
    );

    const message = document.getElementById(
        "staffApprovalMessage"
    );

    const refreshButton = document.getElementById(
        "refreshStaffApprovalsButton"
    );

    if (!navButton || !tableBody || !refreshButton) {
        console.warn("Staff Approval HTML elements were not found.");
        return;
    }

    let currentAdmin = false;

    function showMessage(text, isError = false) {
        if (!message) return;

        message.textContent = text;
        message.style.color = isError ? "#dc2626" : "#16803c";
    }

    function setAdminNavigation(isAdmin) {
        currentAdmin = isAdmin;

        navButton.hidden = !isAdmin;
        navButton.style.display = isAdmin ? "" : "none";

        if (!isAdmin) {
            const approvalPage = document.getElementById(
                "staff-approvalsPage"
            );

            if (approvalPage && !approvalPage.hidden) {
                if (typeof window.showDashboardPage === "function") {
                    window.showDashboardPage("overview");
                }
            }
        }
    }

    function formatDate(dateValue) {
        if (!dateValue) return "Unknown";

        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) {
            return "Unknown";
        }

        return date.toLocaleDateString("en-PH", {
            year: "numeric",
            month: "short",
            day: "numeric"
        });
    }

    function createActionButton(label, className, callback) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;
        button.className = className;

        button.addEventListener("click", callback);

        return button;
    }

    async function getAdminSession() {
        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient
        ) {
            throw new Error("Supabase client is not available.");
        }

        const { data: sessionData, error: sessionError } =
            await supabaseClient.auth.getSession();

        if (sessionError) throw sessionError;

        const user = sessionData?.session?.user;

        if (!user) {
            setAdminNavigation(false);
            return null;
        }

        const { data: profile, error: profileError } =
            await supabaseClient
                .from("profiles")
                .select("id, role, is_active")
                .eq("id", user.id)
                .maybeSingle();

        if (profileError) throw profileError;

        const isAdmin =
            profile?.role === "admin" &&
            profile?.is_active === true;

        setAdminNavigation(isAdmin);

        return isAdmin ? user : null;
    }

    async function loadStaffApprovals() {
        if (!currentAdmin) {
            setAdminNavigation(false);
            return;
        }

        tableBody.replaceChildren();
        showMessage("Loading staff registration requests...");

        try {
            await getAdminSession();

            if (!currentAdmin) {
                throw new Error("Administrator access is required.");
            }

            const { data: requests, error: requestError } =
                await supabaseClient
                    .from("staff_approvals")
                    .select("user_id, email, approved, status, created_at")
                    .order("created_at", { ascending: false });

            if (requestError) throw requestError;

            const userIds = [
                ...new Set(
                    (requests || [])
                        .map(item => item.user_id)
                        .filter(Boolean)
                )
            ];

            let profiles = [];

            if (userIds.length > 0) {
                const { data, error } = await supabaseClient
                    .from("profiles")
                    .select("id, full_name, role, is_active")
                    .in("id", userIds);

                if (error) throw error;

                profiles = data || [];
            }

            const profileMap = new Map(
                profiles.map(profile => [profile.id, profile])
            );

            tableBody.replaceChildren();

            if (requestCount) {
                requestCount.textContent =
                    `${(requests || []).length} requests`;
            }

            if (!requests || requests.length === 0) {
                const row = document.createElement("tr");
                const cell = document.createElement("td");

                cell.colSpan = 5;
                cell.textContent = "No staff registration requests found.";

                row.appendChild(cell);
                tableBody.appendChild(row);

                showMessage("No registration requests available.");
                return;
            }

            requests.forEach(request => {
                const profile = profileMap.get(request.user_id);

                const row = document.createElement("tr");

                const nameCell = document.createElement("td");
                nameCell.textContent =
                    profile?.full_name || request.email || "Unnamed Staff";

                const emailCell = document.createElement("td");
                emailCell.textContent = request.email || "No email";

                const dateCell = document.createElement("td");
                dateCell.textContent = formatDate(request.created_at);

                const statusCell = document.createElement("td");
                const status = request.status ||
                    (request.approved ? "approved" : "pending");

                statusCell.textContent =
                    status.charAt(0).toUpperCase() + status.slice(1);

                const actionCell = document.createElement("td");

                if (status === "pending") {
                    const approveButton = createActionButton(
                        "Approve",
                        "primary-action-button",
                        () => updateStaffStatus(request.user_id, "approve")
                    );

                    const rejectButton = createActionButton(
                        "Reject",
                        "delete-action-button",
                        () => updateStaffStatus(request.user_id, "reject")
                    );

                    actionCell.append(
                        approveButton,
                        rejectButton
                    );
                } else {
                    actionCell.textContent = "No action needed";
                }

                row.append(
                    nameCell,
                    emailCell,
                    dateCell,
                    statusCell,
                    actionCell
                );

                tableBody.appendChild(row);
            });

            showMessage("Staff registration requests loaded successfully.");

        } catch (error) {
            console.error("Staff approval loading error:", error);

            tableBody.replaceChildren();
            showMessage(
                error.message || "Unable to load staff requests.",
                true
            );
        }
    }

    async function updateStaffStatus(userId, action) {
        if (!currentAdmin) {
            showMessage("Administrator access is required.", true);
            return;
        }

        const isApproving = action === "approve";

        const confirmed = window.confirm(
            isApproving
                ? "Are you sure you want to approve this staff account?"
                : "Are you sure you want to reject this staff account?"
        );

        if (!confirmed) return;

        try {
            showMessage("Updating staff account...");

            const { error } = await supabaseClient.rpc(
                isApproving ? "approve_staff" : "reject_staff",
                { p_user_id: userId }
            );

            if (error) throw error;

            showMessage(
                isApproving
                    ? "Staff account approved successfully."
                    : "Staff account rejected successfully."
            );

            await loadStaffApprovals();

        } catch (error) {
            console.error("Staff approval update error:", error);

            showMessage(
                error.message || "Unable to update staff account.",
                true
            );
        }
    }

    refreshButton.addEventListener("click", loadStaffApprovals);

    navButton.addEventListener("click", function () {
        if (currentAdmin) {
            loadStaffApprovals();
        }
    });

    async function refreshAdminAccess() {
        try {
            await getAdminSession();
        } catch (error) {
            console.error("Admin access verification failed:", error);
            setAdminNavigation(false);
        }
    }

    // Check the current session.
    refreshAdminAccess();

    // Update access when login or logout occurs.
    supabaseClient?.auth?.onAuthStateChange(function () {
        window.setTimeout(refreshAdminAccess, 0);
    });

    console.log("BarangayHub: Staff Approval integration loaded.");

})();
