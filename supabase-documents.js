
/* =====================================================
   BARANGAYHUB - SUPABASE DOCUMENTS INTEGRATION
   Online document records:
   LOAD / MIGRATE / ADD / EDIT / DELETE

   Actual file attachments remain in local IndexedDB
   until the Supabase Storage integration is completed.
===================================================== */

(function () {
    "use strict";

    let bhDocumentsCloudReady = false;
    let bhDocumentsLoading = false;
    let bhDocumentsUserId = null;
    let bhDocumentsMigrationDeclinedUserId = null;

    const BH_DOCUMENT_COLUMNS = [
        "id",
        "resident_id",
        "resident_name",
        "type",
        "date_issued",
        "status",
        "notes",
        "file_path",
        "file_name",
        "file_type",
        "file_size",
        "extra_data",
        "created_at",
        "updated_at"
    ].join(",");


    // -------------------------------------------------
    // 1. CONVERT SUPABASE DOCUMENT TO BARANGAYHUB FORMAT
    // -------------------------------------------------

    function bhMapCloudDocument(row) {

        return {
            id: String(row.id),

            residentId: String(row.resident_id || ""),

            residentName: row.resident_name || "",

            type: row.type || "",

            dateIssued: row.date_issued || "",

            status: row.status || "Pending",

            notes: row.notes || "",

            filePath: row.file_path || "",

            fileName: row.file_name || "",

            fileType: row.file_type || "",

            fileSize: row.file_size || null
        };

    }


    // -------------------------------------------------
    // 2. CONVERT BARANGAYHUB DOCUMENT TO SUPABASE FORMAT
    // -------------------------------------------------

    function bhMapDocumentToCloud(doc) {

        const resident = Array.isArray(residents)
            ? residents.find(function (item) {
                return String(item.id) === String(doc.residentId);
            })
            : null;


        return {
            id: String(doc.id),

            resident_id: String(doc.residentId || ""),

            resident_name:
                resident?.name ||
                doc.residentName ||
                null,

            type: String(doc.type || ""),

            date_issued: doc.dateIssued || null,

            status: doc.status || "Pending",

            notes: doc.notes || null,

            updated_at: new Date().toISOString()
        };

    }


    // -------------------------------------------------
    // 3. REFRESH EXISTING BARANGAYHUB DOCUMENT FINDER
    // -------------------------------------------------

    function bhRefreshDocumentsPage() {

        if (typeof renderDocumentResidents === "function") {
            renderDocumentResidents();
        }

        if (typeof updateDashboardCounters === "function") {
            updateDashboardCounters();
        }

    }


    // -------------------------------------------------
    // 4. LOAD DOCUMENTS FROM SUPABASE
    // -------------------------------------------------

    async function bhLoadDocumentsFromSupabase() {

        if (bhDocumentsLoading) return;

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            console.error(
                "BarangayHub: Supabase client unavailable for documents."
            );

            return;
        }

        bhDocumentsLoading = true;

        try {

            // GET CURRENT SESSION

            const {
                data: sessionData,
                error: sessionError
            } = await supabaseClient.auth.getSession();

            if (sessionError) throw sessionError;


            const user = sessionData?.session?.user;

            if (!user) {

                bhDocumentsCloudReady = false;
                bhDocumentsUserId = null;

                return;

            }


            if (
                bhDocumentsCloudReady &&
                bhDocumentsUserId === user.id
            ) {
                return;
            }


            // VERIFY STAFF APPROVAL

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

                bhDocumentsCloudReady = false;

                console.warn(
                    "BarangayHub: This account cannot access documents."
                );

                return;

            }


            // LOAD EXISTING ONLINE DOCUMENTS

            const {
                data: cloudRows,
                error: documentsError
            } = await supabaseClient
                .from("resident_documents")
                .select(BH_DOCUMENT_COLUMNS)
                .order("created_at", {
                    ascending: true
                });

            if (documentsError) throw documentsError;


            let finalRows = cloudRows || [];


            // -------------------------------------------------
            // 5. MIGRATE LOCAL DOCUMENTS IF ONLINE TABLE IS EMPTY
            // -------------------------------------------------

            if (
                finalRows.length === 0 &&
                Array.isArray(residentDocuments) &&
                residentDocuments.length > 0 &&
                bhDocumentsMigrationDeclinedUserId !== user.id
            ) {

                const localSnapshot =
                    residentDocuments.map(function (doc) {
                        return { ...doc };
                    });


                const shouldMigrate = window.confirm(
                    "Your online Document Finder table is empty.\n\n" +
                    "BarangayHub found " +
                    localSnapshot.length +
                    " document record(s) in this browser.\n\n" +
                    "Do you want to copy these document records into Supabase?\n\n" +
                    "Click OK to upload them or Cancel to keep them locally."
                );


                if (!shouldMigrate) {

                    bhDocumentsMigrationDeclinedUserId = user.id;

                    bhDocumentsCloudReady = false;

                    console.info(
                        "BarangayHub: Document migration was not selected."
                    );

                    return;

                }


                // CHECK THE RESIDENTS LINKED TO EACH DOCUMENT

                const {
                    data: cloudResidents,
                    error: residentsError
                } = await supabaseClient
                    .from("residents")
                    .select("id, name");

                if (residentsError) throw residentsError;


                const onlineResidentIds = new Set(
                    (cloudResidents || []).map(function (resident) {
                        return String(resident.id);
                    })
                );


                const validLocalDocuments = [];

                const skippedDocuments = [];


                localSnapshot.forEach(function (doc) {

                    if (
                        doc.residentId &&
                        onlineResidentIds.has(String(doc.residentId))
                    ) {

                        validLocalDocuments.push(doc);

                    } else {

                        skippedDocuments.push(doc);

                    }

                });


                if (validLocalDocuments.length === 0) {

                    throw new Error(
                        "No documents could be migrated because their linked residents were not found online."
                    );

                }


                const uploadRows =
                    validLocalDocuments.map(
                        bhMapDocumentToCloud
                    );


                // UPLOAD DOCUMENT INFORMATION

                const {
                    data: uploadedRows,
                    error: uploadError
                } = await supabaseClient
                    .from("resident_documents")
                    .upsert(
                        uploadRows,
                        { onConflict: "id" }
                    )
                    .select(BH_DOCUMENT_COLUMNS);


                if (uploadError) throw uploadError;


                finalRows = uploadedRows || [];


                console.log(
                    "BarangayHub: Documents migrated to Supabase:",
                    finalRows.length
                );


                if (skippedDocuments.length > 0) {

                    console.warn(
                        "Some documents were skipped because their resident records were not found:",
                        skippedDocuments
                    );

                    alert(
                        skippedDocuments.length +
                        " document record(s) were skipped because their linked residents could not be found online."
                    );

                }

            }


            // CONVERT ONLINE RECORDS

            const onlineDocuments =
                finalRows.map(bhMapCloudDocument);


            // UPDATE THE EXISTING APP ARRAY

            residentDocuments = onlineDocuments;


            // SAVE A LOCAL CACHE

            if (typeof saveArrayToStorage === "function") {

                saveArrayToStorage(
                    DOCUMENTS_STORAGE_KEY,
                    residentDocuments
                );

            }


            bhDocumentsUserId = user.id;

            bhDocumentsCloudReady = true;


            // UPDATE DOCUMENT FINDER

            bhRefreshDocumentsPage();


            console.log(
                "BarangayHub: Documents loaded from Supabase:",
                residentDocuments.length
            );


        } catch (error) {

            bhDocumentsCloudReady = false;

            console.error(
                "BarangayHub: Could not load documents from Supabase:",
                error
            );

            alert(
                "Unable to load online documents. Check your connection and Supabase permissions."
            );

        } finally {

            bhDocumentsLoading = false;

        }

    }


    // -------------------------------------------------
    // 6. ADD OR UPDATE DOCUMENT ONLINE
    // -------------------------------------------------

    // Use the document-level capture phase so that this
    // handler runs before the existing document-form
    // attachment handler in script.js.

    document.addEventListener(
        "submit",
        async function (event) {

            if (
                event.target?.id !== "documentForm" ||
                !bhDocumentsCloudReady
            ) {
                return;
            }


            event.preventDefault();

            event.stopImmediatePropagation();


            const editInput =
                document.getElementById("documentEditId");

            const residentInput =
                document.getElementById("documentResidentInput");

            const typeInput =
                document.getElementById("documentTypeInput");

            const dateInput =
                document.getElementById("documentDateInput");

            const statusInput =
                document.getElementById("documentStatusInput");

            const notesInput =
                document.getElementById("documentNotesInput");

            const message =
                document.getElementById("documentFormMessage");

            const saveButton =
                document.getElementById("saveDocumentButton");

            const fileInput =
                document.getElementById("documentFileInput");


            const editingId =
                editInput?.value || "";

            const residentId =
                residentInput?.value || "";

            const documentType =
                typeInput?.value.trim() || "";

            const dateIssued =
                dateInput?.value || "";

            const status =
                statusInput?.value || "Pending";

            const notes =
                notesInput?.value.trim() || "";


            const resident = residents.find(function (item) {

                return String(item.id) === String(residentId);

            });


            // VALIDATE RESIDENT

            if (!resident) {

                if (message) {
                    message.textContent =
                        "Please select a valid resident.";
                }

                return;

            }


            // VALIDATE DOCUMENT TYPE

            if (!documentType) {

                if (message) {
                    message.textContent =
                        "Please enter a document type.";
                }

                return;

            }


            // VALIDATE DATE

            if (
                dateIssued &&
                dateIssued > getTodayLocalDate()
            ) {

                if (message) {
                    message.textContent =
                        "Date issued cannot be in the future.";
                }

                return;

            }


            // VALIDATE STATUS

            const allowedStatuses = [
                "Pending",
                "Processing",
                "Available",
                "Released"
            ];

            if (!allowedStatuses.includes(status)) {

                if (message) {
                    message.textContent =
                        "Please select a valid document status.";
                }

                return;

            }


            const existingDocument = editingId
                ? residentDocuments.find(function (doc) {
                    return doc.id === editingId;
                })
                : null;


            if (editingId && !existingDocument) {

                if (message) {
                    message.textContent =
                        "Document record could not be found.";
                }

                return;

            }


            // CREATE OR KEEP DOCUMENT ID

            const documentId =
                editingId || generateDocumentId();


            const documentData = {

                id: documentId,

                residentId: residentId,

                residentName: resident.name,

                type: documentType,

                dateIssued: dateIssued,

                status: status,

                notes: notes || "No additional notes."

            };


            const databaseRecord =
                bhMapDocumentToCloud(documentData);


            if (saveButton) {

                saveButton.disabled = true;

                saveButton.textContent = "Saving online...";

            }


            try {

                let savedRecord;


                if (editingId) {

                    // UPDATE ONLINE DOCUMENT

                    const {
                        data,
                        error
                    } = await supabaseClient
                        .from("resident_documents")
                        .update(databaseRecord)
                        .eq("id", editingId)
                        .select(BH_DOCUMENT_COLUMNS)
                        .single();


                    if (error) throw error;

                    savedRecord = data;

                } else {

                    // INSERT NEW ONLINE DOCUMENT

                    const {
                        data,
                        error
                    } = await supabaseClient
                        .from("resident_documents")
                        .insert(databaseRecord)
                        .select(BH_DOCUMENT_COLUMNS)
                        .single();


                    if (error) throw error;

                    savedRecord = data;

                }


                // MAP SAVED RECORD

                const updatedDocument =
                    bhMapCloudDocument(savedRecord);


                if (editingId) {

                    residentDocuments =
                        residentDocuments.map(function (doc) {

                            return doc.id === editingId
                                ? updatedDocument
                                : doc;

                        });

                } else {

                    residentDocuments = [
                        ...residentDocuments,
                        updatedDocument
                    ];

                }


                // KEEP EXISTING BROWSER ATTACHMENT FEATURE
                // Actual online file upload is a separate step.

                const selectedFile =
                    fileInput?.files?.[0] || null;


                if (
                    selectedFile &&
                    typeof bhSaveDocumentFile === "function"
                ) {

                    try {

                        await bhSaveDocumentFile(
                            documentId,
                            selectedFile
                        );

                    } catch (fileError) {

                        console.error(
                            "Local document attachment save failed:",
                            fileError
                        );

                        alert(
                            "The document information was saved online, but the file could not be saved in this browser."
                        );

                    }

                }


                // UPDATE LOCAL CACHE

                saveArrayToStorage(
                    DOCUMENTS_STORAGE_KEY,
                    residentDocuments
                );


                // REFRESH EXISTING PAGE

                bhRefreshDocumentsPage();


                // CLOSE DOCUMENT FORM

                if (
                    typeof closeDocumentFormWindow === "function"
                ) {

                    closeDocumentFormWindow();

                }


                // SHOW UPDATED RESIDENT DOCUMENTS

                if (typeof showResidentDocuments === "function") {

                    showResidentDocuments(resident);

                }


                console.log(
                    "BarangayHub: Document saved online:",
                    documentId
                );


            } catch (error) {

                console.error(
                    "BarangayHub: Document save failed:",
                    error
                );

                if (message) {

                    message.textContent =
                        error.message ||
                        "Unable to save document to Supabase.";

                }

            } finally {

                if (saveButton) {

                    saveButton.disabled = false;

                    saveButton.textContent =
                        editingId
                            ? "Update Document"
                            : "Save Document";

                }

            }

        },
        true
    );


    // -------------------------------------------------
    // 7. DELETE DOCUMENT ONLINE
    // -------------------------------------------------

    // Replace the original delete function so the existing
    // Delete buttons also remove the online database record.

    deleteDocumentRecord = async function (doc) {

        const confirmed = window.confirm(
            "Are you sure you want to delete " +
            doc.type +
            " (" +
            doc.id +
            ") from the online database?"
        );


        if (!confirmed) return;


        if (!bhDocumentsCloudReady) {

            alert(
                "Online document connection is not ready. Please refresh and sign in again."
            );

            return;

        }


        try {

            const {
                data: deletedRows,
                error
            } = await supabaseClient
                .from("resident_documents")
                .delete()
                .eq("id", doc.id)
                .select("id");


            if (error) throw error;


            if (!deletedRows || deletedRows.length === 0) {

                throw new Error(
                    "The document was not deleted. Check your account permissions."
                );

            }


            // UPDATE LOCAL APP ARRAY

            residentDocuments =
                residentDocuments.filter(function (item) {

                    return item.id !== doc.id;

                });


            // REMOVE LOCAL ATTACHMENT IF PRESENT

            if (typeof bhDeleteDocumentFile === "function") {

                try {

                    await bhDeleteDocumentFile(doc.id);

                } catch (fileError) {

                    console.warn(
                        "Local attachment could not be removed:",
                        fileError
                    );

                }

            }


            // SAVE LOCAL CACHE

            saveArrayToStorage(
                DOCUMENTS_STORAGE_KEY,
                residentDocuments
            );


            // UPDATE DOCUMENT FINDER

            if (documentDetailPanel) {
                documentDetailPanel.hidden = true;
            }


            bhRefreshDocumentsPage();


            // SHOW UPDATED RESIDENT DOCUMENTS

            const resident = residents.find(function (item) {

                return String(item.id) === String(doc.residentId);

            });


            if (
                resident &&
                typeof showResidentDocuments === "function"
            ) {

                showResidentDocuments(resident);

            }


            console.log(
                "BarangayHub: Document deleted online:",
                doc.id
            );


        } catch (error) {

            console.error(
                "BarangayHub: Document deletion failed:",
                error
            );

            alert(
                error.message ||
                "Unable to delete document from Supabase."
            );

        }

    };


    // -------------------------------------------------
    // 8. SESSION LISTENER
    // -------------------------------------------------

    if (
        typeof supabaseClient !== "undefined" &&
        supabaseClient?.auth
    ) {

        supabaseClient.auth.onAuthStateChange(
            function (event, session) {

                if (event === "SIGNED_OUT") {

                    bhDocumentsCloudReady = false;

                    bhDocumentsUserId = null;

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

                        bhLoadDocumentsFromSupabase();

                    }, 0);

                }

            }
        );


        // CHECK EXISTING SESSION ON PAGE LOAD

        setTimeout(function () {

            bhLoadDocumentsFromSupabase();

        }, 0);

    }


    // DEBUG HELPER

    window.bhLoadDocumentsFromSupabase =
        bhLoadDocumentsFromSupabase;


    console.log(
        "BarangayHub: Supabase Documents integration loaded."
    );

})();
