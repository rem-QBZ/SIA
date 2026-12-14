
/* =====================================================
   BARANGAYHUB - SUPABASE DOCUMENT STORAGE
   Private PDF / JPG / PNG uploads and downloads
   Storage bucket: barangay-documents
===================================================== */

(function () {
    "use strict";

    const BH_STORAGE_BUCKET = "barangay-documents";
    const BH_STORAGE_MAX_SIZE = 10 * 1024 * 1024;

    const bhStorageMetadata = new Map();

    const originalGetDocumentFile =
        window.bhGetDocumentFile;

    const originalDeleteDocumentFile =
        window.bhDeleteDocumentFile;


    // -------------------------------------------------
    // 1. CHECK AUTHENTICATED SESSION
    // -------------------------------------------------

    async function bhGetStorageUser() {

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            throw new Error("Supabase client is unavailable.");
        }

        const {
            data,
            error
        } = await supabaseClient.auth.getSession();

        if (error) throw error;

        const user = data?.session?.user;

        if (!user) {
            throw new Error("Please sign in before accessing files.");
        }

        return user;

    }


    // -------------------------------------------------
    // 2. LOAD FILE METADATA FROM THE DATABASE
    // -------------------------------------------------

    async function bhRefreshStorageMetadata() {

        try {

            await bhGetStorageUser();

            const {
                data,
                error
            } = await supabaseClient
                .from("resident_documents")
                .select(
                    "id, file_path, file_name, file_type, file_size"
                );

            if (error) throw error;


            bhStorageMetadata.clear();


            (data || []).forEach(function (record) {

                if (record.file_path) {

                    bhStorageMetadata.set(
                        String(record.id),
                        record
                    );

                }

            });


            console.log(
                "BarangayHub: Online file metadata loaded:",
                bhStorageMetadata.size
            );

        } catch (error) {

            console.error(
                "BarangayHub: Could not load file metadata:",
                error
            );

        }

    }


    // -------------------------------------------------
    // 3. GET DOCUMENT FILE METADATA
    // -------------------------------------------------

    async function bhGetCloudFileMetadata(documentId) {

        const cached =
            bhStorageMetadata.get(String(documentId));

        if (cached) return cached;


        const {
            data,
            error
        } = await supabaseClient
            .from("resident_documents")
            .select(
                "id, file_path, file_name, file_type, file_size"
            )
            .eq("id", documentId)
            .maybeSingle();


        if (error) throw error;


        if (data?.file_path) {

            bhStorageMetadata.set(
                String(documentId),
                data
            );

        }

        return data || null;

    }


    // -------------------------------------------------
    // 4. VALIDATE FILE
    // -------------------------------------------------

    function bhValidateCloudFile(file) {

        if (!file) return "Please select a file.";

        if (file.size > BH_STORAGE_MAX_SIZE) {

            return "File exceeds the 10 MB limit.";

        }


        const extension = file.name
            .split(".")
            .pop()
            .toLowerCase();


        const allowedTypes = {

            pdf: "application/pdf",

            jpg: "image/jpeg",

            jpeg: "image/jpeg",

            png: "image/png"

        };


        if (!allowedTypes[extension]) {

            return "Only PDF, JPG and PNG files are allowed.";

        }


        if (
            file.type &&
            file.type !== allowedTypes[extension]
        ) {

            return "The selected file format does not match its extension.";

        }


        return null;

    }


    // -------------------------------------------------
    // 5. CREATE SAFE STORAGE FILE NAME
    // -------------------------------------------------

    function bhMakeSafeFileName(name) {

        return String(name || "document")
            .normalize("NFKD")
            .replace(/[^\w.-]+/g, "_")
            .replace(/^\.+/, "")
            .slice(0, 150);

    }


    // -------------------------------------------------
    // 6. UPLOAD FILE TO SUPABASE STORAGE
    // -------------------------------------------------

    window.bhSaveDocumentFile =
        async function (documentId, file) {

            const validationError =
                bhValidateCloudFile(file);

            if (validationError) {
                throw new Error(validationError);
            }


            const user = await bhGetStorageUser();


            // GET PREVIOUS ATTACHMENT

            const previousMetadata =
                await bhGetCloudFileMetadata(documentId);


            // CREATE A UNIQUE PRIVATE STORAGE PATH

            const safeName =
                bhMakeSafeFileName(file.name);

            const uniqueName =
                `${Date.now()}_${safeName}`;

            const newPath =
                `${user.id}/${documentId}/${uniqueName}`;


            // UPLOAD FILE

            const {
                data: uploadData,
                error: uploadError
            } = await supabaseClient.storage
                .from(BH_STORAGE_BUCKET)
                .upload(newPath, file, {

                    cacheControl: "3600",

                    upsert: false,

                    contentType:
                        file.type || "application/octet-stream"

                });


            if (uploadError) throw uploadError;


            // SAVE STORAGE PATH IN DOCUMENT DATABASE

            const {
                data: updatedDocument,
                error: metadataError
            } = await supabaseClient
                .from("resident_documents")
                .update({

                    file_path: uploadData.path || newPath,

                    file_name: file.name,

                    file_type:
                        file.type || "application/octet-stream",

                    file_size: file.size,

                    updated_at: new Date().toISOString()

                })
                .eq("id", documentId)
                .select(
                    "id, file_path, file_name, file_type, file_size"
                )
                .single();


            // REMOVE NEW UPLOAD IF DATABASE UPDATE FAILED

            if (metadataError) {

                await supabaseClient.storage
                    .from(BH_STORAGE_BUCKET)
                    .remove([newPath]);

                throw metadataError;

            }


            // UPDATE IN-MEMORY FILE METADATA

            bhStorageMetadata.set(
                String(documentId),
                updatedDocument
            );


            // REMOVE PREVIOUS FILE AFTER SUCCESSFUL REPLACEMENT

            if (
                previousMetadata?.file_path &&
                previousMetadata.file_path !== updatedDocument.file_path
            ) {

                const {
                    error: oldFileError
                } = await supabaseClient.storage
                    .from(BH_STORAGE_BUCKET)
                    .remove([previousMetadata.file_path]);


                if (oldFileError) {

                    console.warn(
                        "BarangayHub: New file saved, but the old attachment could not be removed:",
                        oldFileError
                    );

                }

            }


            console.log(
                "BarangayHub: Document uploaded to Supabase Storage:",
                updatedDocument.file_name
            );


            return updatedDocument;

        };


    // -------------------------------------------------
    // 7. DOWNLOAD FILE FROM PRIVATE STORAGE
    // -------------------------------------------------

    window.bhGetDocumentFile =
        async function (documentId) {

            await bhGetStorageUser();


            const metadata =
                await bhGetCloudFileMetadata(documentId);


            // IF NO ONLINE FILE EXISTS, TRY THE OLD LOCAL FILE

            if (!metadata?.file_path) {

                if (
                    typeof originalGetDocumentFile === "function"
                ) {

                    return originalGetDocumentFile(documentId);

                }

                return null;

            }


            const {
                data: blob,
                error
            } = await supabaseClient.storage
                .from(BH_STORAGE_BUCKET)
                .download(metadata.file_path);


            if (error) throw error;


            return {

                documentId: String(documentId),

                fileName: metadata.file_name,

                fileType: metadata.file_type,

                fileSize: metadata.file_size,

                blob: blob

            };

        };


    // -------------------------------------------------
    // 8. DELETE FILE FROM PRIVATE STORAGE
    // -------------------------------------------------

    window.bhDeleteDocumentFile =
        async function (documentId) {

            await bhGetStorageUser();


            const metadata =
                bhStorageMetadata.get(String(documentId));


            if (metadata?.file_path) {

                const {
                    error
                } = await supabaseClient.storage
                    .from(BH_STORAGE_BUCKET)
                    .remove([metadata.file_path]);


                if (error) throw error;


                bhStorageMetadata.delete(String(documentId));


                console.log(
                    "BarangayHub: Online attachment deleted:",
                    documentId
                );


                return true;

            }


            // FALL BACK TO PREVIOUS LOCAL FILE STORAGE

            if (
                typeof originalDeleteDocumentFile === "function"
            ) {

                return originalDeleteDocumentFile(documentId);

            }

            return true;

        };


    // -------------------------------------------------
    // 9. LOAD FILE METADATA AFTER AUTHENTICATION
    // -------------------------------------------------

    if (
        typeof supabaseClient !== "undefined" &&
        supabaseClient?.auth
    ) {

        supabaseClient.auth.onAuthStateChange(
            function (event, session) {

                if (event === "SIGNED_OUT") {

                    bhStorageMetadata.clear();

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

                        bhRefreshStorageMetadata();

                    }, 0);

                }

            }
        );


        setTimeout(function () {

            bhRefreshStorageMetadata();

        }, 0);

    }


    // DEBUG HELPER

    window.bhRefreshStorageMetadata =
        bhRefreshStorageMetadata;


    console.log(
        "BarangayHub: Supabase Storage integration loaded."
    );


/* =====================================================
   BARANGAYHUB - STEP 6K
   MIGRATE OLD LOCAL ATTACHMENTS TO SUPABASE STORAGE

   - Reads files from the existing IndexedDB database.
   - Skips files already uploaded online.
   - Skips files without an online document record.
   - Uploads files one at a time.
   - Keeps all original local files untouched.
===================================================== */

(function () {
    "use strict";

    const DB_NAME = "BarangayHubFiles";
    const STORE_NAME = "documentAttachments";


    // -------------------------------------------------
    // 1. READ EXISTING LOCAL ATTACHMENTS
    // -------------------------------------------------

    function bhReadAllLocalAttachments() {

        return new Promise(function (resolve, reject) {

            const request = indexedDB.open(DB_NAME, 1);

            request.onupgradeneeded = function () {

                const db = request.result;

                if (!db.objectStoreNames.contains(STORE_NAME)) {

                    db.createObjectStore(
                        STORE_NAME,
                        { keyPath: "documentId" }
                    );

                }

            };


            request.onerror = function () {

                reject(
                    request.error ||
                    new Error("Cannot open local attachment storage.")
                );

            };


            request.onsuccess = function () {

                const db = request.result;


                if (!db.objectStoreNames.contains(STORE_NAME)) {

                    db.close();

                    resolve([]);

                    return;

                }


                const transaction = db.transaction(
                    STORE_NAME,
                    "readonly"
                );

                const getAllRequest = transaction
                    .objectStore(STORE_NAME)
                    .getAll();


                let records = [];


                getAllRequest.onsuccess = function () {

                    records = getAllRequest.result || [];

                };


                getAllRequest.onerror = function () {

                    db.close();

                    reject(
                        getAllRequest.error ||
                        new Error("Cannot read local attachment files.")
                    );

                };


                transaction.oncomplete = function () {

                    db.close();

                    resolve(records);

                };


                transaction.onerror = function () {

                    db.close();

                    reject(
                        transaction.error ||
                        new Error("Local attachment database error.")
                    );

                };

            };

        });

    }


    // -------------------------------------------------
    // 2. GET AUTHORIZED SUPABASE SESSION
    // -------------------------------------------------

    async function bhCheckMigrationAccess() {

        if (
            typeof supabaseClient === "undefined" ||
            !supabaseClient?.auth
        ) {
            throw new Error("Supabase client is unavailable.");
        }


        const {
            data: sessionData,
            error: sessionError
        } = await supabaseClient.auth.getSession();


        if (sessionError) throw sessionError;


        if (!sessionData?.session?.user) {

            throw new Error(
                "Please sign in before migrating attachments."
            );

        }


        // VERIFY ACTIVE ADMIN OR APPROVED STAFF

        const {
            data: allowed,
            error: accessError
        } = await supabaseClient.rpc("is_active_staff");


        if (accessError) throw accessError;


        if (allowed !== true) {

            throw new Error(
                "Your account is not approved to access document storage."
            );

        }

    }


    // -------------------------------------------------
    // 3. SHOW MIGRATION PROGRESS
    // -------------------------------------------------

    function bhSetMigrationStatus(message) {

        const status =
            document.getElementById("bhAttachmentMigrationStatus");

        if (status) {

            status.textContent = message;

        }

        console.log("BarangayHub Migration:", message);

    }


    // -------------------------------------------------
    // 4. MIGRATE OLD LOCAL ATTACHMENTS
    // -------------------------------------------------

    async function bhMigrateLocalDocumentAttachments() {

        const button =
            document.getElementById("bhMigrateAttachmentsButton");


        if (button) {
            button.disabled = true;
            button.textContent = "Checking files...";
        }


        try {

            // VERIFY AUTHENTICATION

            await bhCheckMigrationAccess();


            // CHECK UPLOAD FUNCTION

            if (typeof window.bhSaveDocumentFile !== "function") {

                throw new Error(
                    "Supabase Storage upload function is not available."
                );

            }


            // READ LOCAL FILES

            bhSetMigrationStatus(
                "Reading existing local attachments..."
            );


            const localFiles =
                await bhReadAllLocalAttachments();


            if (localFiles.length === 0) {

                bhSetMigrationStatus(
                    "No old local attachments were found in this browser."
                );

                return;

            }


            // LOAD ONLINE DOCUMENT RECORDS

            const {
                data: onlineDocuments,
                error: documentsError
            } = await supabaseClient
                .from("resident_documents")
                .select("id, file_path, file_name");


            if (documentsError) throw documentsError;


            const onlineDocumentMap = new Map();


            (onlineDocuments || []).forEach(function (doc) {

                onlineDocumentMap.set(
                    String(doc.id),
                    doc
                );

            });


            // PREPARE MIGRATION

            const pendingFiles = [];

            const skippedAlreadyOnline = [];

            const skippedMissingDocument = [];

            const skippedInvalidFiles = [];


            localFiles.forEach(function (record) {

                const documentId =
                    String(record.documentId || "");


                const onlineDocument =
                    onlineDocumentMap.get(documentId);


                // DOCUMENT MUST EXIST ONLINE

                if (!onlineDocument) {

                    skippedMissingDocument.push(documentId);

                    return;

                }


                // DO NOT UPLOAD A SECOND COPY

                if (onlineDocument.file_path) {

                    skippedAlreadyOnline.push(documentId);

                    return;

                }


                // CHECK LOCAL FILE CONTENTS

                if (!(record.blob instanceof Blob)) {

                    skippedInvalidFiles.push({
                        documentId: documentId,
                        reason: "Original file data is missing."
                    });

                    return;

                }


                const fileName =
                    record.fileName ||
                    record.blob.name ||
                    "";


                if (!fileName) {

                    skippedInvalidFiles.push({
                        documentId: documentId,
                        reason: "Original filename is missing."
                    });

                    return;

                }


                pendingFiles.push({

                    documentId: documentId,

                    fileName: fileName,

                    fileType:
                        record.fileType ||
                        record.blob.type ||
                        "application/octet-stream",

                    blob: record.blob

                });

            });


            // SHOW MIGRATION SUMMARY

            const summary = [
                `Local attachments found: ${localFiles.length}`,
                `Already online: ${skippedAlreadyOnline.length}`,
                `Missing online document: ${skippedMissingDocument.length}`,
                `Invalid local files: ${skippedInvalidFiles.length}`,
                `Ready to upload: ${pendingFiles.length}`
            ].join("\n");


            console.log(
                "BarangayHub Attachment Migration Summary:\n" +
                summary
            );


            if (pendingFiles.length === 0) {

                bhSetMigrationStatus(
                    "No new attachments need uploading. " +
                    skippedAlreadyOnline.length +
                    " already online."
                );

                return;

            }


            // ASK BEFORE UPLOADING

            const confirmed = window.confirm(
                "BARANGAYHUB ATTACHMENT MIGRATION\n\n" +
                summary +
                "\n\n" +
                "Upload the ready files to your private Supabase Storage bucket?\n\n" +
                "Your local copies will NOT be deleted."
            );


            if (!confirmed) {

                bhSetMigrationStatus(
                    "Migration cancelled. Original local files were kept."
                );

                return;

            }


            // -------------------------------------------------
            // 5. UPLOAD FILES ONE AT A TIME
            // -------------------------------------------------

            let uploaded = 0;

            let failed = 0;

            const failedFiles = [];


            for (
                let index = 0;
                index < pendingFiles.length;
                index++
            ) {

                const record = pendingFiles[index];


                bhSetMigrationStatus(
                    `Uploading ${index + 1} of ${pendingFiles.length}: ${record.fileName}`
                );


                try {

                    const file = new File(
                        [record.blob],
                        record.fileName,
                        {
                            type: record.fileType
                        }
                    );


                    // USE THE EXISTING SECURE STORAGE UPLOADER

                    await window.bhSaveDocumentFile(
                        record.documentId,
                        file
                    );


                    uploaded++;


                    console.log(
                        "Migrated attachment:",
                        record.documentId,
                        record.fileName
                    );


                } catch (error) {

                    failed++;


                    failedFiles.push({

                        documentId: record.documentId,

                        fileName: record.fileName,

                        error: error.message

                    });


                    console.error(
                        "Attachment migration failed:",
                        record.fileName,
                        error
                    );

                }

            }


            // REFRESH ONLINE FILE METADATA

            if (
                typeof window.bhRefreshStorageMetadata === "function"
            ) {

                await window.bhRefreshStorageMetadata();

            }


            // FINAL RESULT

            const result = [

                "ATTACHMENT MIGRATION FINISHED",

                `Successfully uploaded: ${uploaded}`,

                `Already online: ${skippedAlreadyOnline.length}`,

                `Missing online document: ${skippedMissingDocument.length}`,

                `Invalid local files: ${skippedInvalidFiles.length}`,

                `Upload failures: ${failed}`

            ].join("\n");


            console.log(
                "BarangayHub Migration Result:\n" +
                result
            );


            if (failedFiles.length > 0) {

                console.table(failedFiles);

            }


            bhSetMigrationStatus(
                `Migration finished. Uploaded ${uploaded} file(s); ${failed} failed. Original local copies remain محفوظ.`
            );


            alert(result);


        } catch (error) {

            console.error(
                "BarangayHub attachment migration error:",
                error
            );


            bhSetMigrationStatus(
                error.message ||
                "Attachment migration failed."
            );


            alert(
                error.message ||
                "Unable to migrate local attachments."
            );


        } finally {

            if (button) {

                button.disabled = false;

                button.textContent =
                    "Move Existing Attachments Online";

            }

        }

    }


    // -------------------------------------------------
    // 6. ADD MIGRATION BUTTON TO DOCUMENT FINDER
    // -------------------------------------------------

    function bhInstallMigrationButton() {

        const documentsPage =
            document.getElementById("documentsPage");


        if (!documentsPage) {

            console.warn(
                "BarangayHub: Document Finder page not found."
            );

            return;

        }


        if (
            document.getElementById(
                "bhMigrateAttachmentsButton"
            )
        ) {
            return;
        }


        const header =
            documentsPage.querySelector(".directory-header");


        const toolbar =
            header?.querySelector(".resident-toolbar") ||
            header;


        if (!toolbar) {

            console.error(
                "BarangayHub: Document Finder toolbar not found."
            );

            return;

        }


        const button =
            document.createElement("button");


        button.type = "button";

        button.id = "bhMigrateAttachmentsButton";

        button.className = "bh-attachment-button";

        button.textContent =
            "Move Existing Attachments Online";


        button.addEventListener(
            "click",
            bhMigrateLocalDocumentAttachments
        );


        toolbar.appendChild(button);


        const status =
            document.createElement("p");


        status.id = "bhAttachmentMigrationStatus";

        status.setAttribute("role", "status");

        status.style.marginTop = "10px";

        status.style.fontSize = "12px";

        status.style.color = "#295255";

        status.textContent =
            "Existing browser attachments can be migrated to private Supabase Storage.";


        toolbar.appendChild(status);


        console.log(
            "BarangayHub: Attachment migration tool installed."
        );

    }


    // -------------------------------------------------
    // 7. INSTALL MIGRATION BUTTON
    // -------------------------------------------------

    bhInstallMigrationButton();


    // DEBUG HELPER

    window.bhMigrateLocalDocumentAttachments =
        bhMigrateLocalDocumentAttachments;


    console.log(
        "BarangayHub: Step 6K migration tool loaded."
    );

})();


})();
