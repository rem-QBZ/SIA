
/* =====================================================
   BARANGAYHUB - SUPABASE RESIDENTS INTEGRATION
   Connects the existing Residents page to Supabase.
   Existing Members and Documents remain unchanged.
===================================================== */

(function () {
    "use strict";

    let bhResidentsCloudReady = false;
    let bhResidentsLoading = false;
    let bhResidentsUserId = null;
    let bhMigrationDeclinedUserId = null;

    const BH_RESIDENT_COLUMNS = [
        "id",
        "name",
        "full_name",
        "first_name",
        "middle_name",
        "last_name",
        "birth_date",
        "gender",
        "purok",
        "street",
        "barangay",
        "city",
        "contact",
        "email",
        "extra_data",
        "created_at",
        "updated_at"
    ].join(",");


    // -------------------------------------------------
    // 1. CONVERT SUPABASE RECORD TO BARANGAYHUB FORMAT
    // -------------------------------------------------

    function bhMapSupabaseResident(row) {

        const constructedName = [
            row.first_name,
            row.middle_name,
            row.last_name
        ].filter(Boolean).join(" ");

        const extraData = row.extra_data && typeof row.extra_data === "object"
            ? { ...row.extra_data }
            : {};

        return {
            ...extraData,
            extraData,

            id: String(row.id),

            name:
                row.name ||
                row.full_name ||
                constructedName ||
                "Unnamed Resident",

            birthDate: row.birth_date || "",

            gender: row.gender || "",

            purok: row.purok || "",

            street: row.street || "",

            barangay: row.barangay || "",

            city: row.city || "",

            contact: row.contact || "",

            email: row.email || ""
        };
    }


    // -------------------------------------------------
    // 2. CONVERT LOCAL RECORD TO SUPABASE FORMAT
    // -------------------------------------------------

    function bhMapResidentToSupabase(resident) {

        return {
            id: String(resident.id),

            name: String(resident.name || ""),

            full_name: String(resident.name || ""),

            birth_date: resident.birthDate || null,

            gender: resident.gender || null,

            purok: resident.purok || null,

            street: resident.street || null,

            barangay: resident.barangay || null,

            city: resident.city || null,

            contact: resident.contact || null,

            email: resident.email || null,

            extra_data: (function () {
                const extra = { ...(resident.extraData || {}) };
                const fields = typeof RESIDENT_BIODATA_FIELDS !== "undefined"
                    ? RESIDENT_BIODATA_FIELDS
                    : [
    "nickname",
    "birthPlace",
    "civilStatus",
    "religion",
    "citizenship",
    "languages",
    "height",
    "weight",
    "spouse",
    "occupation",
    "presentAddress",
    "permanentAddress",
    "householdId",
"relationship",
"housingType",
"incomeRange",
    "bloodType",
    "governmentPrograms",
    "contact",
    "email"
];
                fields.forEach(function (field) {
                    const key = typeof field === "string" ? field : field.key;
                    if (resident[key] !== undefined && resident[key] !== null) {
                        extra[key] = resident[key];
                    }
                });
                return extra;
            })(),

            updated_at: new Date().toISOString()
        };
    }


    // -------------------------------------------------
    // 3. REFRESH RESIDENTS PAGE
    // -------------------------------------------------

    function bhRefreshResidentsPage() {

        if (typeof renderResidents === "function") {
            renderResidents();
        }

        if (typeof renderDocumentResidents === "function") {
            renderDocumentResidents();
        }

        if (typeof updateDashboardCounters === "function") {
            updateDashboardCounters();
        }

    }


    // -------------------------------------------------
    // 4. LOAD RESIDENTS FROM SUPABASE
    // -------------------------------------------------

    async function bhLoadResidentsFromSupabase() {

        if (bhResidentsLoading) return;

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            console.error(
                "BarangayHub: Supabase client is unavailable."
            );
            return;
        }

        bhResidentsLoading = true;

        try {

            const {
                data: sessionData,
                error: sessionError
            } = await supabaseClient.auth.getSession();

            if (sessionError) throw sessionError;

            const user = sessionData?.session?.user;

            if (!user) {

                bhResidentsCloudReady = false;
                bhResidentsUserId = null;

                return;
            }


            if (
                bhResidentsCloudReady &&
                bhResidentsUserId === user.id
            ) {
                return;
            }


            // VERIFY STAFF ACCOUNT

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

                bhResidentsCloudReady = false;

                console.warn(
                    "BarangayHub: This account is not authorized to load residents."
                );

                return;
            }


            // LOAD ONLINE RESIDENTS

            const {
                data: cloudRows,
                error: residentsError
            } = await supabaseClient
                .from("residents")
                .select(BH_RESIDENT_COLUMNS)
                .order("created_at", {
                    ascending: true
                });

            if (residentsError) throw residentsError;


            let finalRows = cloudRows || [];


            // -------------------------------------------------
            // 5. OFFER TO MIGRATE EXISTING BROWSER RESIDENTS
            // -------------------------------------------------

            if (
                finalRows.length === 0 &&
                Array.isArray(residents) &&
                residents.length > 0 &&
                bhMigrationDeclinedUserId !== user.id
            ) {

                const localSnapshot =
                    residents.map(function (resident) {
                        return { ...resident };
                    });


                const shouldMigrate = window.confirm(
                    "Your Supabase residents table is empty.\n\n" +
                    "BarangayHub found " +
                    localSnapshot.length +
                    " resident record(s) saved in this browser.\n\n" +
                    "Do you want to copy these records into your online Supabase database?\n\n" +
                    "Click OK to upload them, or Cancel to keep them in your browser only."
                );


                if (!shouldMigrate) {

                    bhMigrationDeclinedUserId = user.id;

                    bhResidentsCloudReady = false;

                    console.info(
                        "BarangayHub: Resident migration was not selected."
                    );

                    return;
                }


                const uploadRows =
                    localSnapshot.map(bhMapResidentToSupabase);


                const {
                    data: uploadedRows,
                    error: uploadError
                } = await supabaseClient
                    .from("residents")
                    .upsert(
                        uploadRows,
                        { onConflict: "id" }
                    )
                    .select(BH_RESIDENT_COLUMNS);


                if (uploadError) throw uploadError;

                finalRows = uploadedRows || [];

                console.log(
                    "BarangayHub: Existing browser residents uploaded:",
                    finalRows.length
                );

            }


            // CONVERT ONLINE RECORDS

            const onlineResidents =
                finalRows.map(bhMapSupabaseResident);


            // UPDATE THE APP'S RESIDENT ARRAY

            residents = onlineResidents;


            // SAVE A LOCAL CACHE
            // Supabase remains the main source of truth.

            if (typeof saveArrayToStorage === "function") {

                saveArrayToStorage(
                    RESIDENTS_STORAGE_KEY,
                    residents
                );

            }


            bhResidentsUserId = user.id;

            bhResidentsCloudReady = true;


            // REFRESH EXISTING PAGE

            bhRefreshResidentsPage();


            console.log(
                "BarangayHub: Residents loaded from Supabase:",
                residents.length
            );

        } catch (error) {

            bhResidentsCloudReady = false;

            console.error(
                "BarangayHub: Could not load residents from Supabase:",
                error
            );

            alert(
                "Unable to load online residents. Please check your connection and Supabase permissions."
            );

        } finally {

            bhResidentsLoading = false;

        }

    }


    // -------------------------------------------------
    // 6. SAVE NEW OR UPDATED RESIDENT ONLINE
    // -------------------------------------------------

    const residentFormElement =
        document.getElementById("residentForm");


    if (residentFormElement) {

        residentFormElement.addEventListener(
            "submit",
            async function (event) {

                // Keep the existing local handler active
                // until Supabase residents have loaded.

                if (!bhResidentsCloudReady) {
                    return;
                }


                event.preventDefault();

                event.stopImmediatePropagation();


                const editInput =
                    document.getElementById("residentEditId");

                const nameInput =
                    document.getElementById("residentNameInput");

                const birthInput =
                    document.getElementById("residentBirthDateInput");

                const genderInput =
                    document.getElementById("residentGenderInput");

                const purokInput =
                    document.getElementById("residentPurokInput");

                const streetInput =
                    document.getElementById("residentStreetInput");

                const barangayInput =
                    document.getElementById("residentBarangayInput");

                const cityInput =
                    document.getElementById("residentCityInput");

                const message =
                    document.getElementById("residentFormMessage");

                const saveButton =
                    document.getElementById("saveResidentButton");


                const editingId =
                    editInput?.value || "";

                const residentName =
                    nameInput?.value.trim() || "";

                const birthDate =
                    birthInput?.value || "";

                const residentData = {

                    name: residentName,

                    birthDate: birthDate,

                    gender: genderInput?.value || "",

                    purok: purokInput?.value.trim() || "",

                    street: streetInput?.value.trim() || "",

                    barangay: barangayInput?.value.trim() || "",

                    city: cityInput?.value.trim() || "",

                    ...readResidentBiodataForm()

                };


                // VALIDATE FORM

                const coreValues = [
                    residentData.name, residentData.birthDate, residentData.gender,
                    residentData.purok, residentData.street, residentData.barangay,
                    residentData.city
                ];

                const complete =
                    coreValues.every(function (value) {
                        return String(value).trim() !== "";
                    });


                if (!complete) {

                    if (message) {
                        message.textContent =
                            "Please complete all resident information.";
                    }

                    return;
                }


                if (
                    !birthDate ||
                    birthDate > getTodayLocalDate()
                ) {

                    if (message) {
                        message.textContent =
                            "Date of birth cannot be in the future.";
                    }

                    return;
                }


                if (saveButton) {

                    saveButton.disabled = true;

                    saveButton.textContent = "Saving online...";

                }


                try {

                    const recordId =
                        editingId || generateResidentId();


                    const existingResident = editingId
                        ? residents.find(function (resident) {
                            return resident.id === editingId;
                        })
                        : null;

                    const databaseRecord =
    bhMapResidentToSupabase({
        id: recordId,
        ...residentData
    });

databaseRecord.extra_data = {
    ...(databaseRecord.extra_data || {}),

        householdId:
        document.getElementById("residentHouseholdIdInput")?.value.trim() || "",

    relationship:
        document.getElementById("residentRelationshipInput")?.value || "",


    housingType:
        document.getElementById("residentHousingTypeInput")?.value || "",

    incomeRange:
        document.getElementById("residentIncomeRangeInput")?.value || "",

    bloodType:
        document.getElementById("residentBloodTypeInput")?.value || "",

    governmentPrograms: Array.from(
        document.querySelectorAll(
            'input[name="residentPrograms"]:checked'
        )
    ).map(function (checkbox) {
        return checkbox.value;
    })
};


                    let savedRecord;


                    if (editingId) {

                        // UPDATE ONLINE RECORD

                        const {
                            data,
                            error
                        } = await supabaseClient
                            .from("residents")
                            .update(databaseRecord)
                            .eq("id", editingId)
                            .select(BH_RESIDENT_COLUMNS)
                            .single();


                        if (error) throw error;

                        savedRecord = data;

                    } else {

                        // INSERT NEW ONLINE RECORD

                        const {
                            data,
                            error
                        } = await supabaseClient
                            .from("residents")
                            .insert(databaseRecord)
                            .select(BH_RESIDENT_COLUMNS)
                            .single();


                        if (error) throw error;

                        savedRecord = data;

                    }


                    // UPDATE LOCAL APP STATE

                    const mappedResident =
                        bhMapSupabaseResident(savedRecord);


                    if (editingId) {

                        residents = residents.map(
                            function (resident) {

                                return resident.id === editingId
                                    ? mappedResident
                                    : resident;

                            }
                        );

                    } else {

                        residents = [
                            ...residents,
                            mappedResident
                        ];

                    }


                    // UPDATE LOCAL CACHE

                    saveArrayToStorage(
                        RESIDENTS_STORAGE_KEY,
                        residents
                    );


                    // UPDATE EXISTING PAGE

                    bhRefreshResidentsPage();


                    // CLOSE FORM

                    if (typeof closeResidentFormWindow === "function") {
                        closeResidentFormWindow();
                    }


                    // DISPLAY SAVED DETAILS

                    if (editingId) {

                        showResidentDetails(mappedResident);

                    } else {

                        selectedResidentId = null;

                        if (residentDetailPanel) {
                            residentDetailPanel.hidden = true;
                        }

                    }


                    console.log(
                        "BarangayHub: Resident saved online:",
                        mappedResident.id
                    );


                } catch (error) {

                    console.error(
                        "BarangayHub: Resident save failed:",
                        error
                    );

                    if (message) {

                        message.textContent =
                            error.message ||
                            "Unable to save resident to Supabase.";

                    }

                } finally {

                    if (saveButton) {

                        saveButton.disabled = false;

                        saveButton.textContent =
                            editingId
                                ? "Update Resident"
                                : "Save Resident";

                    }

                }

            },
            true
        );

    }


    // -------------------------------------------------
    // 7. DELETE RESIDENT ONLINE
    // -------------------------------------------------

    const residentDeleteButton =
        document.getElementById("deleteResidentButton");


    if (residentDeleteButton) {

        residentDeleteButton.addEventListener(
            "click",
            async function (event) {

                if (!bhResidentsCloudReady) {
                    return;
                }


                event.preventDefault();

                event.stopImmediatePropagation();


                const resident =
                    residents.find(function (item) {
                        return item.id === selectedResidentId;
                    });


                if (!resident) return;


                const confirmed = window.confirm(
                    "Are you sure you want to delete " +
                    resident.name +
                    " from the online residents database?"
                );


                if (!confirmed) return;


                try {

                    const {
                        data: deletedRows,
                        error
                    } = await supabaseClient
                        .from("residents")
                        .delete()
                        .eq("id", resident.id)
                        .select("id");


                    if (error) throw error;

                    if (!deletedRows || deletedRows.length === 0) {

                        throw new Error(
                            "No resident was deleted. Please check your account permissions."
                        );

                    }


                    // UPDATE LOCAL APP STATE

                    residents = residents.filter(function (item) {

                        return item.id !== resident.id;

                    });


                    // REMOVE LINKED LOCAL DOCUMENT RECORDS
                    // Online document records are handled separately later.

                    residentDocuments =
                        residentDocuments.filter(function (doc) {

                            return doc.residentId !== resident.id;

                        });


                    saveArrayToStorage(
                        RESIDENTS_STORAGE_KEY,
                        residents
                    );

                    saveArrayToStorage(
                        DOCUMENTS_STORAGE_KEY,
                        residentDocuments
                    );


                    selectedResidentId = null;


                    if (residentDetailPanel) {
                        residentDetailPanel.hidden = true;
                    }


                    bhRefreshResidentsPage();


                    console.log(
                        "BarangayHub: Resident deleted online:",
                        resident.id
                    );


                } catch (error) {

                    console.error(
                        "BarangayHub: Resident delete failed:",
                        error
                    );

                    alert(
                        error.message ||
                        "Unable to delete resident from Supabase."
                    );

                }

            },
            true
        );

    }


    // -------------------------------------------------
    // 8. RELOAD RESIDENTS AFTER AUTHENTICATION
    // -------------------------------------------------

    if (
        typeof supabaseClient !== "undefined" &&
        supabaseClient?.auth
    ) {

        supabaseClient.auth.onAuthStateChange(
            function (event, session) {

                if (event === "SIGNED_OUT") {

                    bhResidentsCloudReady = false;

                    bhResidentsUserId = null;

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

                    // Defer database calls until the auth callback exits.

                    setTimeout(function () {

                        bhLoadResidentsFromSupabase();

                    }, 0);

                }

            }
        );


        // Also check an existing session on page load.

        setTimeout(function () {

            bhLoadResidentsFromSupabase();

        }, 0);

    }


    // Debug helper

    window.bhLoadResidentsFromSupabase =
        bhLoadResidentsFromSupabase;


    console.log(
        "BarangayHub: Supabase Residents integration loaded."
    );

})();
