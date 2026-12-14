
/* =====================================================
   BARANGAYHUB - SUPABASE MEMBERS INTEGRATION
   Online Add / Edit / Delete / Search
   Existing script.js remains unchanged.
===================================================== */

(function () {
    "use strict";

    let bhMembersCloudReady = false;
    let bhMembersLoading = false;
    let bhMembersUserId = null;
    let bhMembersMigrationDeclinedUserId = null;

    const BH_MEMBER_COLUMNS = [
        "id",
        "name",
        "position",
        "contact",
        "email",
        "office",
        "extra_data",
        "created_at",
        "updated_at"
    ].join(",");


    // -------------------------------------------------
    // 1. MAP DATABASE RECORD TO BARANGAYHUB FORMAT
    // -------------------------------------------------

    function bhMapCloudMember(row) {

        return {
            id: String(row.id),
            name: row.name || "",
            position: row.position || "",
            contact: row.contact || "Not provided",
            email: row.email || "Not provided",
            office: row.office || ""
        };

    }


    // -------------------------------------------------
    // 2. MAP BARANGAYHUB RECORD TO DATABASE FORMAT
    // -------------------------------------------------

    function bhMapMemberToCloud(member) {

        return {
            id: String(member.id),
            name: String(member.name || ""),
            position: member.position || null,

            contact:
                !member.contact ||
                member.contact === "Not provided"
                    ? null
                    : member.contact,

            email:
                !member.email ||
                member.email === "Not provided"
                    ? null
                    : member.email,

            office: member.office || null,

            updated_at: new Date().toISOString()
        };

    }


    // -------------------------------------------------
    // 3. REFRESH EXISTING BARANGAYHUB INTERFACE
    // -------------------------------------------------

    function bhRefreshMembersPage() {

        if (typeof renderMembers === "function") {
            renderMembers();
        }

        if (typeof updateDashboardCounters === "function") {
            updateDashboardCounters();
        }

    }


    // -------------------------------------------------
    // 4. LOAD MEMBERS FROM SUPABASE
    // -------------------------------------------------

    async function bhLoadMembersFromSupabase() {

        if (bhMembersLoading) return;

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            console.error(
                "BarangayHub: Supabase client unavailable for members."
            );
            return;
        }

        bhMembersLoading = true;

        try {

            const {
                data: sessionData,
                error: sessionError
            } = await supabaseClient.auth.getSession();

            if (sessionError) throw sessionError;

            const user = sessionData?.session?.user;

            if (!user) {

                bhMembersCloudReady = false;
                bhMembersUserId = null;

                return;

            }


            if (
                bhMembersCloudReady &&
                bhMembersUserId === user.id
            ) {
                return;
            }


            // VERIFY AUTHORIZED STAFF

            const {
                data: profile,
                error: profileError
            } = await supabaseClient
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

                bhMembersCloudReady = false;

                console.warn(
                    "BarangayHub: Account is not authorized to load members."
                );

                return;

            }


            // LOAD ONLINE MEMBERS

            const {
                data: cloudRows,
                error: membersError
            } = await supabaseClient
                .from("barangay_members")
                .select(BH_MEMBER_COLUMNS)
                .order("created_at", {
                    ascending: true
                });

            if (membersError) throw membersError;


            let finalRows = cloudRows || [];


            // -------------------------------------------------
            // 5. MIGRATE EXISTING LOCAL MEMBERS IF TABLE IS EMPTY
            // -------------------------------------------------

            if (
                finalRows.length === 0 &&
                Array.isArray(barangayMembers) &&
                barangayMembers.length > 0 &&
                bhMembersMigrationDeclinedUserId !== user.id
            ) {

                const localSnapshot =
                    barangayMembers.map(function (member) {
                        return { ...member };
                    });


                const shouldMigrate = window.confirm(
                    "Your online Barangay Members table is empty.\n\n" +
                    "BarangayHub found " +
                    localSnapshot.length +
                    " member record(s) saved in this browser.\n\n" +
                    "Do you want to copy these records into your Supabase database?\n\n" +
                    "Click OK to upload or Cancel to keep them locally."
                );


                if (!shouldMigrate) {

                    bhMembersMigrationDeclinedUserId = user.id;

                    bhMembersCloudReady = false;

                    console.info(
                        "BarangayHub: Member migration was not selected."
                    );

                    return;

                }


                const uploadRows =
                    localSnapshot.map(bhMapMemberToCloud);


                const {
                    data: uploadedRows,
                    error: uploadError
                } = await supabaseClient
                    .from("barangay_members")
                    .upsert(
                        uploadRows,
                        { onConflict: "id" }
                    )
                    .select(BH_MEMBER_COLUMNS);


                if (uploadError) throw uploadError;

                finalRows = uploadedRows || [];

                console.log(
                    "BarangayHub: Existing members uploaded:",
                    finalRows.length
                );

            }


            // CONVERT ONLINE DATA

            const onlineMembers =
                finalRows.map(bhMapCloudMember);


            // UPDATE EXISTING APP ARRAY

            barangayMembers = onlineMembers;


            // SAVE LOCAL CACHE

            if (typeof saveArrayToStorage === "function") {

                saveArrayToStorage(
                    MEMBERS_STORAGE_KEY,
                    barangayMembers
                );

            }


            bhMembersUserId = user.id;

            bhMembersCloudReady = true;


            // REFRESH MEMBERS DIRECTORY

            bhRefreshMembersPage();


            console.log(
                "BarangayHub: Members loaded from Supabase:",
                barangayMembers.length
            );


        } catch (error) {

            bhMembersCloudReady = false;

            console.error(
                "BarangayHub: Could not load members:",
                error
            );

            alert(
                "Unable to load online Barangay Members. Please check your Supabase permissions."
            );

        } finally {

            bhMembersLoading = false;

        }

    }


    // -------------------------------------------------
    // 6. SAVE NEW OR UPDATED MEMBER ONLINE
    // -------------------------------------------------

    const memberFormElement =
        document.getElementById("memberForm");


    if (memberFormElement) {

        memberFormElement.addEventListener(
            "submit",
            async function (event) {

                // Keep the existing prototype handler available
                // when there is no active Supabase connection.

                if (!bhMembersCloudReady) {
                    return;
                }


                event.preventDefault();

                event.stopImmediatePropagation();


                const editInput =
                    document.getElementById("memberEditId");

                const nameInput =
                    document.getElementById("memberNameInput");

                const positionInput =
                    document.getElementById("memberPositionInput");

                const contactInput =
                    document.getElementById("memberContactInput");

                const emailInput =
                    document.getElementById("memberEmailInput");

                const officeInput =
                    document.getElementById("memberOfficeInput");

                const message =
                    document.getElementById("memberFormMessage");

                const saveButton =
                    document.getElementById("saveMemberButton");


                const editingId =
                    editInput?.value || "";


                const memberData = {

                    name: nameInput?.value.trim() || "",

                    position: positionInput?.value || "",

                    contact:
                        contactInput?.value.trim() || "Not provided",

                    email:
                        emailInput?.value.trim() || "Not provided",

                    office:
                        officeInput?.value.trim() || ""

                };


                // VALIDATE REQUIRED FIELDS
if (
    !memberData.name ||
    !memberData.position
) {
    memberFormMessage.textContent =
        "Please complete the name and position.";

    return;
}


                if (saveButton) {

                    saveButton.disabled = true;

                    saveButton.textContent = "Saving online...";

                }


                try {

                    const memberId =
                        editingId || generateMemberId();


                    const databaseRecord =
                        bhMapMemberToCloud({
                            id: memberId,
                            ...memberData
                        });


                    let savedRecord;


                    if (editingId) {

                        // UPDATE EXISTING MEMBER

                        const {
                            data,
                            error
                        } = await supabaseClient
                            .from("barangay_members")
                            .update(databaseRecord)
                            .eq("id", editingId)
                            .select(BH_MEMBER_COLUMNS)
                            .single();


                        if (error) throw error;

                        savedRecord = data;

                    } else {

                        // INSERT NEW MEMBER

                        const {
                            data,
                            error
                        } = await supabaseClient
                            .from("barangay_members")
                            .insert(databaseRecord)
                            .select(BH_MEMBER_COLUMNS)
                            .single();


                        if (error) throw error;

                        savedRecord = data;

                    }


                    // UPDATE APP ARRAY

                    const updatedMember =
                        bhMapCloudMember(savedRecord);


                    if (editingId) {

                        barangayMembers =
                            barangayMembers.map(function (member) {

                                return member.id === editingId
                                    ? updatedMember
                                    : member;

                            });

                    } else {

                        barangayMembers = [
                            ...barangayMembers,
                            updatedMember
                        ];

                    }


                    // UPDATE LOCAL CACHE

                    saveArrayToStorage(
                        MEMBERS_STORAGE_KEY,
                        barangayMembers
                    );


                    // REFRESH DIRECTORY

                    bhRefreshMembersPage();


                    // CLOSE FORM

                    if (typeof closeMemberFormWindow === "function") {
                        closeMemberFormWindow();
                    }


                    // SHOW UPDATED MEMBER DETAILS

                    if (editingId) {

                        showMemberDetails(updatedMember);

                    } else {

                        selectedMemberId = null;

                        if (memberDetailPanel) {
                            memberDetailPanel.hidden = true;
                        }

                    }


                    console.log(
                        "BarangayHub: Member saved online:",
                        updatedMember.id
                    );


                } catch (error) {

                    console.error(
                        "BarangayHub: Member save failed:",
                        error
                    );

                    if (message) {

                        message.textContent =
                            error.message ||
                            "Unable to save member to Supabase.";

                    }

                } finally {

                    if (saveButton) {

                        saveButton.disabled = false;

                        saveButton.textContent =
                            editingId
                                ? "Update Member"
                                : "Save Member";

                    }

                }

            },
            true
        );

    }


    // -------------------------------------------------
    // 7. DELETE MEMBER ONLINE
    // -------------------------------------------------

    const memberDeleteButton =
        document.getElementById("deleteMemberButton");


    if (memberDeleteButton) {

        memberDeleteButton.addEventListener(
            "click",
            async function (event) {

                if (!bhMembersCloudReady) {
                    return;
                }


                event.preventDefault();

                event.stopImmediatePropagation();


                const member =
                    barangayMembers.find(function (item) {

                        return item.id === selectedMemberId;

                    });


                if (!member) return;


                const confirmed = window.confirm(
                    "Are you sure you want to delete " +
                    member.name +
                    " from the online Barangay Members database?"
                );


                if (!confirmed) return;


                try {

                    const {
                        data: deletedRows,
                        error
                    } = await supabaseClient
                        .from("barangay_members")
                        .delete()
                        .eq("id", member.id)
                        .select("id");


                    if (error) throw error;


                    if (!deletedRows || deletedRows.length === 0) {

                        throw new Error(
                            "No member was deleted. Please check your account permissions."
                        );

                    }


                    // UPDATE LOCAL APP ARRAY

                    barangayMembers =
                        barangayMembers.filter(function (item) {

                            return item.id !== member.id;

                        });


                    saveArrayToStorage(
                        MEMBERS_STORAGE_KEY,
                        barangayMembers
                    );


                    selectedMemberId = null;


                    if (memberDetailPanel) {
                        memberDetailPanel.hidden = true;
                    }


                    bhRefreshMembersPage();


                    console.log(
                        "BarangayHub: Member deleted online:",
                        member.id
                    );


                } catch (error) {

                    console.error(
                        "BarangayHub: Member deletion failed:",
                        error
                    );

                    alert(
                        error.message ||
                        "Unable to delete member from Supabase."
                    );

                }

            },
            true
        );

    }


    // -------------------------------------------------
    // 8. AUTOMATIC SESSION LISTENER
    // -------------------------------------------------

    if (
        typeof supabaseClient !== "undefined" &&
        supabaseClient?.auth
    ) {

        supabaseClient.auth.onAuthStateChange(
            function (event, session) {

                if (event === "SIGNED_OUT") {

                    bhMembersCloudReady = false;

                    bhMembersUserId = null;

                    return;

                }


                if (
                    session?.user &&
                    [
                        "SIGNED_IN",
                        "INITIAL_SESSION",
                        "TOKEN_REFRESHED"
                    ].includes(event)
                ) {

                    setTimeout(function () {

                        bhLoadMembersFromSupabase();

                    }, 0);

                }

            }
        );


        // CHECK EXISTING SESSION

        setTimeout(function () {

            bhLoadMembersFromSupabase();

        }, 0);

    }


    // DEBUG HELPER

    window.bhLoadMembersFromSupabase =
        bhLoadMembersFromSupabase;


    console.log(
        "BarangayHub: Supabase Members integration loaded."
    );

})();
