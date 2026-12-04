//shared by every page
//const PB_URL = "http://127.0.0.1:8090";
const PB_URL = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
    ? "http://127.0.0.1:8090"
    : window.location.origin;
const pb = new PocketBase(PB_URL);

$(document).ready(function () {
    setupHeader();
    setupLogout();
    setupLoginDialog();
});

//logged in user info
function currentUser() {
    return pb.authStore.record || pb.authStore.model;
}

//header greeting and avatar

function setupHeader() {
    //only show account stuff on logged in pages
    if ($(".header-account").length === 0) return;

    //if not logged in should be on homealt page
    if (!pb.authStore.isValid) {
        window.location.replace("HomeAlt.html");
        return;
    }

    renderUser(currentUser());

    //refresh in the background
    pb.collection("users")
        .authRefresh()
        .then(function () {
            renderUser(currentUser());
        })
        .catch(function (err) {
            //status 0 means the server couldn't be reached, so keep the saved login
            if (err && (err.status === 401 || err.status === 403 || err.status === 404)) {
                pb.authStore.clear();
                window.location.replace("HomeAlt.html");
            }
        });
}

function renderUser(user) {
    if (!user) return;

    const name = user.displayName || user.username;
    $(".header-account > span").text("Hi, " + name + "!");

    //the header avatar, plus the avatar next to the reply box on the post page
    const avatars = $(".header-account .header-avatar, .reply-input-row .header-avatar");
    avatars.attr("alt", user.username + "'s profile picture");
    if (user.avatar) {
        avatars.attr("src", pb.files.getURL(user, user.avatar));
    }
}

//log out
function setupLogout() {
    $('.sidebar-link[href="HomeAlt.html"]').on("click", function () {
        pb.authStore.clear();
    });
}

//error messages
function describeActionError(err, action) {
    if (err && err.status === 0) {
        return "Can't reach the server. Make sure PocketBase is running at " + PB_URL + " and try again.";
    }
    if (err && (err.status === 401 || err.status === 403)) {
        return "You don't have permission to " + action + ".";
    }
    return "Couldn't " + action + ". Please try again.";
}

//login popup
function describeLoginError(err) {
    if (err && err.status === 0) {
        return "Can't reach the server. Make sure PocketBase is running at " + PB_URL + " and try again.";
    }
    if (err && err.status === 400) {
        return "Incorrect email or password.";
    }
    if (err && err.status === 429) {
        return "Too many attempts. Please wait a minute and try again.";
    }
    return "Something went wrong logging in. Please try again.";
}

function setupLoginDialog() {
    const dialog = document.getElementById("loginDialog");
    if (!dialog) return;

    const form = $("#loginForm");
    const error = $("#loginError");
    const submit = $("#loginSubmit");

    function showError(message) {
        error.text(message).prop("hidden", !message);
    }

    //open from login link
    $(".login-link").on("click", function (e) {
        e.preventDefault();

        //skip if already logged in
        if (pb.authStore.isValid) {
            window.location.href = "index.html";
            return;
        }
        dialog.showModal();
    });

    //cancel
    $("#loginCancel").on("click", function () {
        dialog.close();
    });
    $(dialog).on("click", function (e) {
        if (e.target === dialog) dialog.close();
    });

    $(dialog).on("close", function () {
        form[0].reset();
        showError("");
    });

    form.on("submit", async function (e) {
        e.preventDefault();
        showError("");
        submit.prop("disabled", true).text("Logging in…");

        try {
            await pb.collection("users").authWithPassword(
                $("#loginEmail").val().trim(),
                $("#loginPassword").val()
            );

            window.location.href = "index.html";
        } catch (err) {
            console.error("Login failed:", err);
            showError(describeLoginError(err));
            $("#loginPassword").val("").trigger("focus");
            submit.prop("disabled", false).text("Log In");
        }
    });
}

//user's shelves (used for tag on posts)

const SHELF_TAG_TEXT = {
    "Reading": "You are reading",
    "Read": "You have read",
    "Want to Read": "You want to read",
};

//returns shelf info for logged in user
async function getMyShelfMap() {
    const map = {};
    const me = currentUser();
    if (!me) return map;

    try {
        const records = await pb.collection("shelf_items").getFullList({
            filter: pb.filter("user = {:id}", { id: me.id }),
            fields: "book,shelf,chapter",
            requestKey: null,
        });
        records.forEach(function (record) {
            map[record.book] = { shelf: record.shelf, chapter: record.chapter || 0 };
        });
    } catch (err) {
        console.warn("Could not load your shelves:", err);
    }
    return map;
}

function shouldBlurSpoiler(post, myShelf) {
    if (!post.spoiler) return false;
    if (isBaseline()) return true; //baseline
    if (!myShelf) return true; //not shelved
    if (myShelf.shelf === "Read") return false;
    if (myShelf.shelf === "Reading") return myShelf.chapter <= post.chapter;
    return true; //want to read
}

//---------- baseline switch (for the study) ----------
//?baseline=1 turns OFF technique (baseline on), ?baseline=0 turns it back ON.
//choice carries over between pages
//Baseline = Every post marked as a spoiler stays hidden no matter what the viewer has read.

const BASELINE_STORAGE_KEY = "inkwoodBaseline";

(function applyBaselineParam() {
    try {
        const value = new URLSearchParams(window.location.search).get("baseline");
        if (value === "1") localStorage.setItem(BASELINE_STORAGE_KEY, "1");
        else if (value === "0") localStorage.removeItem(BASELINE_STORAGE_KEY);
    } catch (err) {

    }
})();

function isBaseline() {
    try {
        return localStorage.getItem(BASELINE_STORAGE_KEY) === "1";
    } catch (err) {
        return false;
    }
}