
/* =====================================================
   BARANGAYHUB - STAFF REGISTRATION
   Supabase Authentication Integration
===================================================== */

(function () {
    "use strict";

    const registrationForm =
        document.getElementById("registrationForm");

    const registrationMessage =
        document.getElementById("registrationMessage");

    const emailInput =
        document.getElementById("registerEmail");

    if (!registrationForm || !registrationMessage || !emailInput) {
        console.warn("Staff registration elements were not found.");
        return;
    }

    // Always return to the actual page currently being used.
    const confirmationRedirectUrl =
        window.location.origin + window.location.pathname;

    let lastRegisteredEmail = "";

    function showMessage(text, isError = false) {
        registrationMessage.textContent = text;
        registrationMessage.style.color =
            isError ? "#dc2626" : "#16803c";
    }

    // Create a resend button without changing the HTML.
    const resendButton = document.createElement("button");

    resendButton.type = "button";
    resendButton.className = "text-button";
    resendButton.textContent = "Resend Confirmation Email";
    resendButton.hidden = true;

    registrationMessage.insertAdjacentElement(
        "afterend",
        resendButton
    );

    // REGISTER STAFF ACCOUNT
    registrationForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();

        const fullName =
            document.getElementById("registerFullName")?.value.trim();

        const email =
            emailInput.value.trim().toLowerCase();

        const position =
            document.getElementById("registerPosition")?.value;

        const password =
            document.getElementById("registerPassword")?.value;

        const confirmPassword =
            document.getElementById("registerConfirmPassword")?.value;

        const submitButton =
            registrationForm.querySelector('button[type="submit"]');

        resendButton.hidden = true;

        if (!fullName || !email || !position || !password || !confirmPassword) {
            showMessage("Please complete all registration fields.", true);
            return;
        }

        if (password.length < 8) {
            showMessage("Password must contain at least 8 characters.", true);
            return;
        }

        if (password !== confirmPassword) {
            showMessage("Your passwords do not match.", true);
            return;
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showMessage("Please enter a valid email address.", true);
            return;
        }

        try {
            if (
                typeof supabaseClient === "undefined" ||
                !supabaseClient?.auth
            ) {
                throw new Error("Supabase is not initialized.");
            }

            if (submitButton) submitButton.disabled = true;

            showMessage("Creating your staff registration...");

            const { data, error } =
                await supabaseClient.auth.signUp({
                    email: email,
                    password: password,
                    options: {
                        emailRedirectTo: confirmationRedirectUrl,
                        data: {
                            full_name: fullName,
                            position: position
                        }
                    }
                });

            if (error) throw error;

            if (!data?.user) {
                throw new Error("No user account was returned by Supabase.");
            }

            lastRegisteredEmail = email;

            // Detect an email that may already be registered.
            if (
                Array.isArray(data.user.identities) &&
                data.user.identities.length === 0
            ) {
                showMessage(
                    "This email may already be registered. You can request a fresh confirmation email below."
                );

                resendButton.hidden = false;
                return;
            }

            // Clear any session created when email confirmation is disabled.
            if (data.session) {
                const { error: signOutError } =
                    await supabaseClient.auth.signOut();

                if (signOutError) {
                    console.error("Could not clear registration session:", signOutError);
                }
            }

            // Keep the email available for resending.
            document.getElementById("registerPassword").value = "";
            document.getElementById("registerConfirmPassword").value = "";

            showMessage(
                "Registration submitted! Check your email for the confirmation link. Your account still needs administrator approval."
            );

            resendButton.hidden = false;

            console.log("BarangayHub: Staff registration submitted.");

        } catch (error) {
            console.error("Staff registration error:", error);

            showMessage(
                error.message || "Registration failed. Please try again.",
                true
            );

            if (lastRegisteredEmail) {
                resendButton.hidden = false;
            }

        } finally {
            if (submitButton) submitButton.disabled = false;
        }

    }, true);


    // RESEND CONFIRMATION EMAIL
    resendButton.addEventListener("click", async function () {
        const email =
            emailInput.value.trim().toLowerCase() ||
            lastRegisteredEmail;

        if (!email) {
            showMessage("Enter your registration email address first.", true);
            return;
        }

        try {
            resendButton.disabled = true;

            showMessage("Sending a fresh confirmation email...");

            const { error } =
                await supabaseClient.auth.resend({
                    type: "signup",
                    email: email,
                    options: {
                        emailRedirectTo: confirmationRedirectUrl
                    }
                });

            if (error) throw error;

            lastRegisteredEmail = email;

            showMessage(
                "A new confirmation email has been requested. Open the newest email and use its link."
            );

        } catch (error) {
            console.error("Resend confirmation error:", error);

            showMessage(
                error.message || "Unable to resend confirmation email.",
                true
            );

        } finally {
            resendButton.disabled = false;
        }
    });

    console.log("BarangayHub: Staff Registration integration loaded.");

})();
