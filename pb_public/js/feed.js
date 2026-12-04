//PB_URL and pb come from auth.js

//SVG paths for like and comment buttons
const HEART_PATH = "M20.42 4.58a5.4 5.4 0 0 0-7.65 0L12 5.36l-.77-.78a5.4 5.4 0 0 0-7.65 7.65l.77.78L12 21l7.65-7.99.77-.78a5.4 5.4 0 0 0 0-7.65z";
const COMMENT_PATH = "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z";

//on load
$(document).ready(function () {
    loadPosts();
    loadShelfPanel();
});

//replace feed with status message
function showFeedMessage(message, isError) {
    $("#feed")
        .empty()
        .append(
            $('<p class="status-message"></p>')
                .toggleClass("status-message-error", !!isError)
                .attr("role", isError ? "alert" : "status")
                .text(message)
        );
}

//describe errors
function describeError(err, what) {
    if (err && err.status === 0) {
        return "Can't reach the server. Make sure PocketBase is running at " + PB_URL + " and try again.";
    }
    return "Something went wrong loading " + what + ". Please try again.";
}

//get number of replies on post
async function getReplyCounts() {
    const counts = {};
    try {
        const replies = await pb.collection("replies").getFullList({
            fields: "id,postId",
        });
        replies.forEach(function (reply) {
            counts[reply.postId] = (counts[reply.postId] || 0) + 1;
        });
    } catch (err) {
        console.warn("Could not load reply counts:", err);
    }
    return counts;
}

//load posts
async function loadPosts() {
    showFeedMessage("Loading posts…");

    try {
        //load posts and reply count, as well as shelves
        const [posts, counts, myShelves] = await Promise.all([
        pb.collection("posts").getFullList({
            sort: "-created",
            expand: "user,book",
        }),
        getReplyCounts(),
        getMyShelfMap(),
    ]);

        $("#feed").empty();
        let shown = 0;

        posts.forEach(function (post) {
            if (!post.expand || !post.expand.user || !post.expand.book) {
                console.warn(
                    "Skipping post " + post.id + ": user/book did not expand. " +
                        "Check the View API rules on users and books, and the relation field names on posts.",
                    post
                );
                return;
            }
            $("#feed").append(buildPost(post, counts[post.id] || 0, myShelves[post.book]));
            shown++;
        });

        if (shown === 0) {
            showFeedMessage("No posts to show yet.");
        }
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load posts:", err);
        showFeedMessage(describeError(err, "posts"), true);
    }
}

//if click on post
function openPost(id) {
    window.location.href = "Post.html?id=" + id;
}

//build a post
function buildPost(post, replyCount, myShelf) {
    const user = post.expand.user;
    const book = post.expand.book;
    const hideSpoiler = shouldBlurSpoiler(post, myShelf);

    // <article class="post"> ... </article>
    const article = $('<article class="post" tabindex="0" role="link"></article>')
        .attr("aria-label", "Open post: " + user.displayName + " on " + book.title)
        .on("click", function () {
            openPost(post.id);
        })

        //keyboard functionality for accessibility
        .on("keydown", function (e) {
            if (e.key === "Enter" && e.target === this) {
                openPost(post.id);
            }
        });

    //flag if spoiler
    if (hideSpoiler) {
        article.addClass("is-spoiler");
    }

    //post header (user and book info)
    const top = $('<div class="post-top"></div>').appendTo(article);

    const postUser = $('<div class="post-user"></div>').appendTo(top);
    $('<img class="avatar">')
        .attr("src", pb.files.getURL(user, user.avatar))
        .attr("alt", user.username + "'s profile picture")
        .appendTo(postUser);

    const names = $('<div class="user-names"></div>').appendTo(postUser);
    $('<span class="display-name"></span>').text(user.displayName).appendTo(names);
    $('<span class="username"></span>').text("@" + user.username).appendTo(names);

    const bookInfo = $('<div class="book-info"></div>').appendTo(top);
    $('<h2 class="book-title"></h2>').text(book.title).appendTo(bookInfo);
    $('<span class="book-author"></span>').text(book.author).appendTo(bookInfo);

    //actual post content (cover + text)
    const content = $('<div class="post-content"></div>').appendTo(article);
    $('<img class="post-cover">')
        .attr("src", pb.files.getURL(book, book.cover))
        .attr("alt", "Book cover for " + book.title)
        .appendTo(content);

    if (hideSpoiler) {
        //spoiler posts wrap the text add button
        const wrap = $('<div class="post-text-wrap"></div>').appendTo(content);
        $('<p class="post-text"></p>').text(post.text).appendTo(wrap);
        $('<button class="spoiler-overlay-btn" type="button">View Spoilers</button>')
            .on("click", function (e) {
                e.stopPropagation();
                $(this).closest(".post").removeClass("is-spoiler");
            })
            .appendTo(wrap);
    } else {
        $('<p class="post-text"></p>').text(post.text).appendTo(content);
    }

    //post footer (tags and action buttons)
    const footer = $('<div class="post-footer"></div>')
        .on("click", function (e) {
            e.stopPropagation();
        })
        .appendTo(article);

    const tags = $('<div class="post-tags"></div>').appendTo(footer);
    $('<span class="tag"></span>').text("Chapter " + post.chapter).appendTo(tags);
    
    //tag reflects the shelf the person VIEWING the post has this book on (no tag if it isn't shelved)
    const shelfText = SHELF_TAG_TEXT[myShelf && myShelf.shelf];
    if (shelfText) {
        $('<span class="tag"></span>').text(shelfText).appendTo(tags);
    }
    $('<span class="timestamp"></span>').text(timeAgo(post.created)).appendTo(tags);

    //add spoiler blur and button if spoiler flag
    if (hideSpoiler) {
        $('<button class="hide-spoiler-btn" type="button">Hide Spoilers</button>')
            .on("click", function () {
                $(this).closest(".post").addClass("is-spoiler");
            })
            .appendTo(tags);
    }

    const actions = $('<div class="post-actions"></div>').appendTo(footer);
    buildActionButton("Like post", HEART_PATH, post.likes || 0).appendTo(actions);
    buildActionButton("View comments", COMMENT_PATH, replyCount || 0).appendTo(actions);

    return article;
}

//build like/comment button
function buildActionButton(label, pathD, count) {
    const btn = $('<button class="post-action" type="button"></button>').attr("aria-label", label);

    $(
        '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' +
            '<path d="' + pathD + '" />' +
            "</svg>"
    ).appendTo(btn);

    $('<span class="action-count"></span>').text(count).appendTo(btn);
    return btn;
}

//convert date to "time ago" format
function timeAgo(dateString) {
    const then = new Date(dateString.replace(" ", "T"));
    const seconds = Math.floor((Date.now() - then) / 1000);

    const units = [
        ["y", 31536000],
        ["mo", 2592000],
        ["wk", 604800],
        ["d", 86400],
        ["h", 3600],
        ["m", 60],
    ];
    for (const [label, size] of units) {
        if (seconds >= size) {
            return Math.floor(seconds / size) + label + " ago";
        }
    }
    return "just now";
}

//fill the shelves panel on the right from the logged-in user's shelves
async function loadShelfPanel() {

    const targets = {
        "Reading": "#currentlyReadingShelfScroll",
        "Want to Read": "#wantToReadShelfScroll",
        "Read": "#readShelfScroll",
    };

    try {
        //the API rules only return this user's own records
        const records = await pb.collection("shelf_items").getFullList({
            sort: "-created",
            expand: "book",
            requestKey: null,
        });

        Object.keys(targets).forEach(function (shelf) {
            //clears the hardcoded placeholder covers
            const scroll = $(targets[shelf]).empty();
            let count = 0;

            records.forEach(function (item) {
                if (item.shelf !== shelf || !item.expand || !item.expand.book) return;
                const book = item.expand.book;

                $('<img class="carousel-cover">')
                    .attr("src", pb.files.getURL(book, book.cover))
                    .attr("alt", "Book cover for " + book.title)
                    .css("cursor", "pointer")
                    .on("click", function () {
                        window.location.href = "Shelves.html";
                    })
                    .appendTo(scroll);
                count++;
            });

            if (count === 0) {
                scroll.append($('<p class="status-message"></p>').text("Nothing here yet."));
            }
        });
    } catch (err) {
        if (err && err.isAbort) return;
        //on failure the placeholder covers stay as they are
        console.warn("Could not load your shelves:", err);
    }
}