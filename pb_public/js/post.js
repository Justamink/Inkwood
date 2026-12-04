//PB_URL and pb come from auth.js

//SVG paths for the action buttons
const HEART_PATH = "M20.42 4.58a5.4 5.4 0 0 0-7.65 0L12 5.36l-.77-.78a5.4 5.4 0 0 0-7.65 7.65l.77.78L12 21l7.65-7.99.77-.78a5.4 5.4 0 0 0 0-7.65z";
const COMMENT_PATH = "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z";
const EDIT_PATH = "M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z";
const TRASH_PATHS = [
    "M3 6h18",
    "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
    "M10 11v6",
    "M14 11v6",
    "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2",
];

let currentPostId = null;
let replyCount = 0;

//on load
$(document).ready(function () {
    loadPost();
    setupReplyForm();
});

//build status message (loading, empty, error)
function statusMessage(message, isError) {
    return $('<p class="status-message"></p>')
        .toggleClass("status-message-error", !!isError)
        .attr("role", isError ? "alert" : "status")
        .text(message);
}

//replace post with status message
function showPostMessage(message, isError) {
    $("#post-main").empty().append(statusMessage(message, isError));
}

//replace replies with status message
function showRepliesMessage(message, isError) {
    $("#replies-list").empty().append(statusMessage(message, isError));
}

//describe errors
function describeError(err, what) {
    if (err && err.status === 0) {
        return "Can't reach the server. Make sure PocketBase is running at " + PB_URL + " and try again.";
    }
    return "Something went wrong loading " + what + ". Please try again.";
}

//load post named in url
async function loadPost() {
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) {
        showPostMessage("No post selected.", true);
        return;
    }

    showPostMessage("Loading post…");

    try {
        const post = await pb.collection("posts").getOne(id, {
            expand: "user,book",
        });

        if (!post.expand || !post.expand.user || !post.expand.book) {
            console.warn("Post " + post.id + ": user/book did not expand. Check the View API rules.", post);
            showPostMessage("Could not load this post.", true);
            return;
        }

        currentPostId = post.id;
        document.title = post.expand.user.displayName + " on " + post.expand.book.title + " — Inkwood";
        const myShelves = await getMyShelfMap();
        renderPost(post, myShelves[post.book]);
        renderBookPanel(post.expand.book);
        loadReplies(post.id);
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load post:", err);

        if (err && err.status === 404) {
            showPostMessage("This post doesn't exist or has been removed.", true);
        } else {
            showPostMessage(describeError(err, "this post"), true);
        }
    }
}

//fill in original post
function renderPost(post, myShelf) {
    const user = post.expand.user;
    const book = post.expand.book;
    const article = $("#post-main").empty();

    //post header (user and book info)
    const top = $('<div class="post-top"></div>').appendTo(article);

    const postUser = $('<div class="post-user"></div>').appendTo(top);
    $('<img class="header-avatar">')
        .attr("src", pb.files.getURL(user, user.avatar))
        .attr("alt", user.username + "'s profile picture")
        .appendTo(postUser);

    const names = $('<div class="user-names"></div>').appendTo(postUser);
    $('<h3 class="display-name"></h3>').text(user.displayName).appendTo(names);
    $('<span class="username"></span>').text("@" + user.username).appendTo(names);

    const bookInfo = $('<div class="book-info"></div>').appendTo(top);
    $('<h2 class="book-title"></h2>').text(book.title).appendTo(bookInfo);
    $('<span class="book-author"></span>').text(book.author).appendTo(bookInfo);

    //post content (cover + text)
    const content = $('<div class="post-content"></div>').appendTo(article);
    $('<img class="post-cover">')
        .attr("src", pb.files.getURL(book, book.cover))
        .attr("alt", "Book cover for " + book.title)
        .appendTo(content);
    $('<p class="post-text"></p>').text(post.text).appendTo(content);

    //post footer (tags and action buttons)
    const footer = $('<div class="post-footer"></div>').appendTo(article);

    const tags = $('<div class="post-tags"></div>').appendTo(footer);
    $('<span class="tag tag-chapter"></span>').text("Chapter " + post.chapter).appendTo(tags);
    
    //tag reflects the shelf the person VIEWING the post has this book on (no tag if it isn't shelved)
    const shelfText = SHELF_TAG_TEXT[myShelf && myShelf.shelf];
    if (shelfText) {
        $('<span class="tag tag-status"></span>').text(shelfText).appendTo(tags);
    }
    $('<span class="timestamp"></span>').text(timeAgo(post.created)).appendTo(tags);

    const actions = $('<div class="post-actions"></div>').appendTo(footer);

    //edit and delete if user wrote post
    const me = currentUser();
    if (me && post.user === me.id) {
        buildActionButton("Edit post", EDIT_PATH, "Edit")
            .on("click", function () {
                window.location.href = "PostCreation.html?edit=" + post.id;
            })
            .appendTo(actions);

        buildActionButton("Delete post", TRASH_PATHS, "Delete")
            .on("click", function () {
                deletePost(post, $(this));
            })
            .appendTo(actions);
    }

    buildActionButton("Like post", HEART_PATH, post.likes || 0).appendTo(actions);

    //real number set once replies load
    const commentBtn = buildActionButton("View comments", COMMENT_PATH, post.commentCount || 0).appendTo(actions);
    commentBtn.find(".action-count").attr("id", "comment-count");

    //shows if edit/delete fails
    $('<p class="form-error" id="postActionError" role="alert" hidden></p>').appendTo(article);
}

//delete post, go back to feed
async function deletePost(post, button) {
    if (!window.confirm("Delete this post? This can't be undone.")) return;

    const error = $("#postActionError");
    error.prop("hidden", true);
    button.prop("disabled", true);

    try {
        await pb.collection("posts").delete(post.id);
        window.location.href = "index.html";
    } catch (err) {
        console.error("Could not delete post:", err);
        error.text(describeActionError(err, "delete this post")).prop("hidden", false);
        button.prop("disabled", false);
    }
}

//fill in book info panel
function renderBookPanel(book) {
    $("#book-title").text(book.title);
    $("#book-author").text(book.author);

    if (book.summary) {
        $("#book-summary").text(book.summary);
    } else {
        $(".book-panel-summary").hide();
    }
}

//load replies for this post
async function loadReplies(postId) {
    showRepliesMessage("Loading replies…");

    try {
        const replies = await pb.collection("replies").getFullList({
            filter: pb.filter("postId = {:id}", { id: postId }),
            sort: "-created",
            expand: "user",
        });

        const list = $("#replies-list").empty();
        let shown = 0;

        replies.forEach(function (reply) {
            if (!reply.expand || !reply.expand.user) {
                console.warn("Skipping reply " + reply.id + ": user did not expand. Check the View API rule on users.", reply);
                return;
            }
            list.append(buildReply(reply));
            shown++;
        });

        if (shown === 0) {
            showRepliesMessage("No replies yet.");
        }

        replyCount = replies.length;
        $("#comment-count").text(replyCount);
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load replies:", err);
        showRepliesMessage(describeError(err, "replies"), true);
    }
}

//post a reply
function setupReplyForm() {
    const form = $(".reply-input-row");
    const input = $("#replyInput");
    const button = $("#replyButton");
    const error = $("#replyError");

    function showReplyError(message) {
        error.text(message).prop("hidden", !message);
    }

    form.on("submit", async function (e) {
        e.preventDefault();

        const text = input.val().trim();
        const me = currentUser();
        if (!text || !me || !currentPostId) return;

        showReplyError("");
        button.prop("disabled", true).text("Replying…");

        try {
            //user info comes from login
            const reply = await pb.collection("replies").create(
                { text: text, user: me.id, postId: currentPostId },
                { expand: "user" }
            );

            if (!reply.expand || !reply.expand.user) {
                reply.expand = { user: me };
            }

            input.val("");
            $("#replies-list .status-message").remove();
            $("#replies-list").prepend(buildReply(reply));

            replyCount++;
            $("#comment-count").text(replyCount);
        } catch (err) {
            console.error("Could not post reply:", err);
            showReplyError(describeActionError(err, "post your reply"));
        } finally {
            button.text("Reply").prop("disabled", input.val().trim().length === 0);
        }
    });
}

//build a reply
function buildReply(reply) {
    const user = reply.expand.user;
    const article = $('<article class="reply"></article>');

    const postUser = $('<div class="post-user"></div>').appendTo(article);
    $('<img class="header-avatar">')
        .attr("src", pb.files.getURL(user, user.avatar))
        .attr("alt", user.username + "'s profile picture")
        .appendTo(postUser);

    const names = $('<div class="user-names"></div>').appendTo(postUser);
    $('<h3 class="display-name"></h3>').text(user.displayName).appendTo(names);
    $('<span class="username"></span>').text("@" + user.username).appendTo(names);

    $('<p class="reply-text"></p>').text(reply.text).appendTo(article);

    const footer = $('<div class="reply-footer"></div>').appendTo(article);
    $('<span class="timestamp"></span>').text(timeAgo(reply.created)).appendTo(footer);

    const actions = $('<div class="post-actions"></div>').appendTo(footer);

    //edit and delete only if current user wrote this reply
    const me = currentUser();
    if (me && reply.user === me.id) {
        buildActionButton("Edit reply", EDIT_PATH)
            .on("click", function () {
                startEditReply(reply, article);
            })
            .appendTo(actions);

        buildActionButton("Delete reply", TRASH_PATHS)
            .on("click", function () {
                deleteReply(reply, article, $(this));
            })
            .appendTo(actions);
    }

    buildActionButton("Like reply", HEART_PATH, reply.likes || 0).appendTo(actions);
    buildActionButton("Reply", COMMENT_PATH).appendTo(actions); //no count on this one

    //shows if edit/delete fails
    $('<p class="form-error reply-action-error" role="alert" hidden></p>').appendTo(article);

    return article;
}
//delete reply
async function deleteReply(reply, article, button) {
    if (!window.confirm("Delete this reply? This can't be undone.")) return;

    const error = article.find(".reply-action-error");
    error.prop("hidden", true);
    button.prop("disabled", true);

    try {
        await pb.collection("replies").delete(reply.id);
        article.remove();

        replyCount--;
        $("#comment-count").text(replyCount);
        if ($("#replies-list .reply").length === 0) {
            showRepliesMessage("No replies yet.");
        }
    } catch (err) {
        console.error("Could not delete reply:", err);
        error.text(describeActionError(err, "delete this reply")).prop("hidden", false);
        button.prop("disabled", false);
    }
}

//make reply editable
function startEditReply(reply, article) {
    if (article.find(".reply-edit-row").length) return; //already editing

    const textEl = article.find(".reply-text");
    const error = article.find(".reply-action-error");

    const row = $('<div class="reply-edit-row"></div>').insertAfter(textEl);
    const input = $('<input type="text" class="reply-input reply-edit-input">')
        .attr("aria-label", "Edit your reply")
        .val(reply.text)
        .appendTo(row);
    const save = $('<button class="reply-button" type="button">Save</button>').appendTo(row);
    const cancel = $('<button class="reply-button reply-cancel-button" type="button">Cancel</button>').appendTo(row);

    textEl.hide();
    input.trigger("focus");

    function close() {
        row.remove();
        textEl.show();
    }

    input.on("input", function () {
        save.prop("disabled", input.val().trim().length === 0);
    });
    input.on("keydown", function (e) {
        if (e.key === "Enter") save.trigger("click");
        if (e.key === "Escape") close();
    });
    cancel.on("click", close);

    save.on("click", async function () {
        const text = input.val().trim();
        if (!text) return;

        error.prop("hidden", true);
        save.prop("disabled", true).text("Saving…");

        try {
            const updated = await pb.collection("replies").update(reply.id, { text: text });
            reply.text = updated.text; //keeps the edit box correct if it's opened again
            textEl.text(updated.text);
            close();
        } catch (err) {
            console.error("Could not save reply:", err);
            error.text(describeActionError(err, "save your changes")).prop("hidden", false);
            save.prop("disabled", false).text("Save");
        }
    });
}

//build an icon button
function buildActionButton(label, pathD, count) {
    const btn = $('<button class="post-action" type="button"></button>').attr("aria-label", label);

    const paths = [].concat(pathD)
        .map(function (d) {
            return '<path d="' + d + '" />';
        })
        .join("");

    $(
        '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' +
            paths +
            "</svg>"
    ).appendTo(btn);

    if (count !== undefined) {
        $('<span class="action-count"></span>').text(count).appendTo(btn);
    }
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