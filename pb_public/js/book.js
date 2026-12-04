//book page (Book.html, or Book.html?book=<book id>&chapter=<number>)
//PB_URL, pb, currentUser(), describeActionError(), SHELF_TAG_TEXT and shouldBlurSpoiler() come from auth.js,
//which has to load before this file

//SVG paths for like and comment buttons
const HEART_PATH = "M20.42 4.58a5.4 5.4 0 0 0-7.65 0L12 5.36l-.77-.78a5.4 5.4 0 0 0-7.65 7.65l.77.78L12 21l7.65-7.99.77-.78a5.4 5.4 0 0 0 0-7.65z";
const COMMENT_PATH = "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z";

let myItems = []; //every shelf_items record of the logged-in user (each with expand.book)
let myShelves = {}; //{ bookId: { shelf, chapter } } in the shape shouldBlurSpoiler() expects
let allBooks = null; //cached after the first time the book list loads
let selectedBook = null;
let selectedChapter = 0; //0 = the book has no chapter count, so no chapter filtering
let bookPosts = []; //every post about the selected book (filtered by chapter when drawn)
let replyCounts = {};
let postsRequestId = 0; //so a slow response for a book you've already left gets ignored

$(document).ready(async function () {
    setupDialogs();
    setupCarouselArrows();
    setupPicker();
    setupScrubber();

    renderSelectedBook();
    showPostsMessage("Select a book to see posts about it.");

    //shelves first, so the book's shelf status is right the moment a book shows up
    await loadMyShelves();

    //opened with ?book=<id> (and optionally &chapter=<n>)
    const params = new URLSearchParams(window.location.search);
    const bookId = params.get("book");
    if (bookId) {
        selectBookById(bookId, Number(params.get("chapter")) || 0);
    }
});

//---------- helpers ----------

function showError(message) {
    $("#bookError").text(message).prop("hidden", !message);
}

function statusMessage(message, isError) {
    return $('<p class="status-message"></p>')
        .toggleClass("status-message-error", !!isError)
        .attr("role", isError ? "alert" : "status")
        .text(message);
}

function showPostsMessage(message, isError) {
    $("#bookPosts").empty().append(statusMessage(message, isError));
}

function totalChapters(book) {
    return Math.floor(book.chapters) || 0;
}

function findMyItem(bookId) {
    return myItems.find(function (item) {
        return item.book === bookId;
    });
}

//"2026-11-16 17:49:00.000Z" -> "11/16/2026"
function formatDate(str) {
    if (!str) return "";
    const d = new Date(String(str).replace(" ", "T"));
    return isNaN(d) ? "" : d.toLocaleDateString("en-US");
}

//read-only stars, rating is 0.5 to 5
function buildStars(rating) {
    const el = $('<span class="shelf-stars" role="img"></span>').attr("aria-label", "Rated " + rating + " out of 5 stars");
    $('<span class="stars-bg" aria-hidden="true">★★★★★</span>').appendTo(el);
    $('<span class="stars-fg" aria-hidden="true">★★★★★</span>').appendTo(el);
    el[0].style.setProperty("--rating", (rating / 5) * 100 + "%");
    return el;
}

//keep the url in step with the selection, so a refresh (or a shared link) keeps the book and chapter
function updateUrl() {
    try {
        const params = new URLSearchParams();
        if (selectedBook) {
            params.set("book", selectedBook.id);
            if (selectedChapter) params.set("chapter", selectedChapter);
        }
        const query = params.toString();
        window.history.replaceState(null, "", "Book.html" + (query ? "?" + query : ""));
    } catch (err) {
        //not important (some setups, like opening the file directly, don't allow this)
    }
}

function setupDialogs() {
    $(".picker-dialog").each(function () {
        const dialog = this;
        //clicking the dark area outside closes it
        $(dialog).on("click", function (e) {
            if (e.target === dialog) dialog.close();
        });
        $(dialog).find("[data-close]").on("click", function () {
            dialog.close();
        });
    });
}

function setupCarouselArrows() {
    $(".carousel-arrow[data-dir]").on("click", function () {
        const dir = Number($(this).attr("data-dir"));
        const scroller = $(this).closest(".carousel-row").find(".carousel-scroll")[0];
        scroller.scrollBy({ left: dir * 220, behavior: "smooth" });
    });
}

//---------- the viewer's shelves (status card + right hand panel) ----------

async function loadMyShelves() {
    try {
        //the API rules only return this user's own records
        const records = await pb.collection("shelf_items").getFullList({
            sort: "-created",
            expand: "book",
            requestKey: null,
        });

        myItems = records.filter(function (record) {
            return record.expand && record.expand.book;
        });
        myShelves = {};
        myItems.forEach(function (item) {
            myShelves[item.book] = { shelf: item.shelf, chapter: item.chapter || 0 };
        });
        renderShelfPanel();
    } catch (err) {
        if (err && err.isAbort) return;
        console.warn("Could not load your shelves:", err);
        $("#currentlyReadingShelfScroll, #wantToReadShelfScroll, #readShelfScroll")
            .empty()
            .append(statusMessage("Couldn't load your shelves.", true));
    }
}

function renderShelfPanel() {
    const targets = {
        "Reading": "#currentlyReadingShelfScroll",
        "Want to Read": "#wantToReadShelfScroll",
        "Read": "#readShelfScroll",
    };

    Object.keys(targets).forEach(function (shelf) {
        const scroll = $(targets[shelf]).empty();
        let count = 0;

        myItems.forEach(function (item) {
            if (item.shelf !== shelf) return;
            const book = item.expand.book;

            //clicking a cover on the panel shows that book here
            $('<button class="panel-cover-btn" type="button"></button>')
                .attr("aria-label", "Show posts about " + book.title)
                .on("click", function () {
                    selectBook(book, 0);
                })
                .append(
                    $('<img class="carousel-cover">')
                        .attr("src", pb.files.getURL(book, book.cover))
                        .attr("alt", "Book cover for " + book.title)
                )
                .appendTo(scroll);
            count++;
        });

        if (count === 0) {
            scroll.append(statusMessage("Nothing here yet."));
        }
    });
}

//---------- picking a book ----------

function setupPicker() {
    //the Select Book button and the cover are rebuilt whenever the selection changes, so listen on the card
    $("#bookCard").on("click", "[data-pick]", function () {
        $("#bookSearch").val("");
        document.getElementById("bookDialog").showModal();
        loadBooks();
    });

    $("#bookCard").on("click", "[data-clear]", function (e) {
        e.stopPropagation();
        clearBook();
    });

    $("#bookSearch").on("input", function () {
        if (allBooks) renderBookList();
    });
}

function showBookListMessage(message, isError) {
    $("#bookList")
        .empty()
        .append($('<li class="status-message"></li>').toggleClass("status-message-error", !!isError).text(message));
}

async function loadBooks() {
    if (allBooks) {
        renderBookList();
        return;
    }

    showBookListMessage("Loading books…");
    try {
        allBooks = await pb.collection("books").getFullList({ sort: "title" });
        renderBookList();
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load books:", err);
        showBookListMessage(describeActionError(err, "load the books"), true);
    }
}

function renderBookList() {
    const term = $("#bookSearch").val().trim().toLowerCase();
    const matches = allBooks.filter(function (book) {
        return (book.title + " " + book.author).toLowerCase().includes(term);
    });

    if (matches.length === 0) {
        showBookListMessage(term ? "No books match your search." : "There are no books yet.");
        return;
    }

    const list = $("#bookList").empty();
    matches.forEach(function (book) {
        const item = $("<li></li>").appendTo(list);
        const btn = $('<button class="picker-item" type="button"></button>')
            .on("click", function () {
                document.getElementById("bookDialog").close();
                selectBook(book, 0);
            })
            .appendTo(item);

        $('<img class="picker-cover">')
            .attr("src", pb.files.getURL(book, book.cover))
            .attr("alt", "")
            .appendTo(btn);

        const info = $('<span class="picker-item-info"></span>').appendTo(btn);
        $('<span class="picker-item-title"></span>').text(book.title).appendTo(info);
        $('<span class="picker-item-author"></span>').text(book.author).appendTo(info);
    });
}

//used when the page is opened with ?book=<id>
async function selectBookById(bookId, chapter) {
    try {
        const book =
            (allBooks && allBooks.find(function (b) { return b.id === bookId; })) ||
            (await pb.collection("books").getOne(bookId));
        selectBook(book, chapter);
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load the book:", err);
        if (err && err.status === 404) {
            showPostsMessage("That book couldn't be found.", true);
        } else {
            showPostsMessage(describeActionError(err, "load this book"), true);
        }
    }
}

//chapter = 0 means "start where the viewer is": their chapter if they're reading it, otherwise chapter 1
function selectBook(book, chapter) {
    selectedBook = book;
    showError("");

    const total = totalChapters(book);
    //baseline (?baseline=1): no chapter filtering, so every post about the book shows in one list
    if (total < 1 || isBaseline()) {
        selectedChapter = 0;
    } else {
        const mine = findMyItem(book.id);
        let start = chapter;
        if (!start) {
            start = mine && mine.shelf === "Reading" && mine.chapter >= 1 ? mine.chapter : 1;
        }
        selectedChapter = Math.min(Math.max(start, 1), total);
    }

    document.title = book.title + " — Inkwood";
    renderSelectedBook();
    renderScrubber();
    updateUrl();
    loadBookPosts(book);
}

function clearBook() {
    selectedBook = null;
    selectedChapter = 0;
    bookPosts = [];
    replyCounts = {};
    postsRequestId++; //ignore any posts still on their way
    document.title = "Book — Inkwood";

    showError("");
    renderSelectedBook();
    renderScrubber();
    updateUrl();
    showPostsMessage("Select a book to see posts about it.");
}

//---------- the selected book card ----------

function renderSelectedBook() {
    const card = $("#bookCard").empty();

    if (!selectedBook) {
        $('<button class="book-select-btn" type="button" data-pick></button>')
            .append('<span>Select Book</span><span class="book-select-plus">+</span>')
            .appendTo(card);
        $('<p class="book-select-hint"></p>')
            .text("Choose a book to see what people are saying about it, one chapter at a time.")
            .appendTo(card);
        return;
    }

    const book = selectedBook;

    //cover (click it to pick a different book) with an X to clear the selection
    const coverWrap = $('<div class="book-cover-wrap"></div>').appendTo(card);
    $('<button class="book-cover-btn" type="button" data-pick></button>')
        .attr("aria-label", "Change book (currently " + book.title + ")")
        .append(
            $('<img class="book-select-cover">')
                .attr("src", pb.files.getURL(book, book.cover))
                .attr("alt", "Book cover for " + book.title)
        )
        .appendTo(coverWrap);
    $('<button class="book-clear-btn" type="button" data-clear aria-label="Clear selected book">×</button>').appendTo(coverWrap);

    const info = $('<div class="book-select-info"></div>').appendTo(card);
    $('<h2 class="book-select-title"></h2>').text(book.title).appendTo(info);
    $('<span class="book-select-author"></span>').text(book.author).appendTo(info);
    info.append(buildStatus(book));
}

//the viewer's own shelf status for the book
function buildStatus(book) {
    const box = $('<div class="book-status"></div>');
    const item = findMyItem(book.id);

    if (!item) {
        $('<span class="book-status-none"></span>').text("You have not shelved this book").appendTo(box);
        return box;
    }

    $('<span class="tag"></span>').text(SHELF_TAG_TEXT[item.shelf] || item.shelf).appendTo(box);

    if (item.shelf === "Reading") {
        const total = totalChapters(book);
        const text = item.chapter > 0 ? "Chapter " + item.chapter + (total ? " of " + total : "") : "Not started yet";
        $('<span class="book-status-detail"></span>').text(text).appendTo(box);
    } else if (item.shelf === "Read") {
        if (item.rating > 0) {
            const line = $('<span class="book-status-detail book-rating-line"></span>').appendTo(box);
            line.append(buildStars(item.rating));
            $("<span></span>").text(item.rating + " / 5").appendTo(line);
        }
        const finished = formatDate(item.finishedDate);
        if (finished) {
            $('<span class="book-status-detail"></span>').text("Finished " + finished).appendTo(box);
        }
    }

    return box;
}

//---------- posts ----------

async function loadBookPosts(book) {
    const requestId = ++postsRequestId;
    showPostsMessage("Loading posts…");

    try {
        //every post about this book, once. scrubbing between chapters just filters this list
        const posts = await pb.collection("posts").getFullList({
            filter: pb.filter("book = {:id}", { id: book.id }),
            sort: "-created",
            expand: "user,book",
            requestKey: null,
        });
        const counts = await getReplyCountsFor(
            posts.map(function (p) {
                return p.id;
            })
        );

        if (requestId !== postsRequestId) return; //a different book was picked in the meantime
        bookPosts = posts;
        replyCounts = counts;
        renderPosts();
    } catch (err) {
        if (requestId !== postsRequestId) return;
        if (err && err.isAbort) return;
        console.error("Could not load posts:", err);
        showPostsMessage(describeActionError(err, "load the posts"), true);
    }
}

//{ postId: numberOfReplies } for just the given posts
async function getReplyCountsFor(postIds) {
    const counts = {};
    if (postIds.length === 0) return counts;

    try {
        const filter = postIds
            .map(function (id) {
                return pb.filter("postId = {:id}", { id: id });
            })
            .join(" || ");
        const replies = await pb.collection("replies").getFullList({
            filter: filter,
            fields: "id,postId",
            requestKey: null,
        });
        replies.forEach(function (reply) {
            counts[reply.postId] = (counts[reply.postId] || 0) + 1;
        });
    } catch (err) {
        //posts should still show, just with 0 replies
        console.warn("Could not load reply counts:", err);
    }
    return counts;
}

//draw the posts for the selected chapter (or all of them if the book has no chapter count)
function renderPosts() {
    if (!selectedBook) return;

    const list = $("#bookPosts").empty();
    let shown = 0;

    bookPosts.forEach(function (post) {
        if (selectedChapter && Number(post.chapter) !== selectedChapter) return;

        if (!post.expand || !post.expand.user || !post.expand.book) {
            console.warn("Skipping post " + post.id + ": user/book did not expand. Check the View API rules on users and books.", post);
            return;
        }
        list.append(buildPost(post, replyCounts[post.id] || 0, myShelves[post.book]));
        shown++;
    });

    if (shown === 0) {
        showPostsMessage(
            selectedChapter ? "No posts about chapter " + selectedChapter + " yet." : "No posts about this book yet."
        );
    }

    list.scrollTop(0);
    updateWarning();
}

//---------- chapter scrubber ----------

function setupScrubber() {
    $("#chapterRange").on("input", function () {
        selectedChapter = Number($(this).val());
        paintScrubber();
        renderPosts();
        updateUrl();
    });
}

function renderScrubber() {
    const total = selectedBook ? totalChapters(selectedBook) : 0;
    const scrubber = $("#chapterScrubber");

    //baseline (?baseline=1): no scrubber and no chapter warning
    if (total < 1 || isBaseline()) {
        scrubber.prop("hidden", true);
        $("#chapterWarning").prop("hidden", true);
        return;
    }

    $("#chapterRange").attr("max", total).val(selectedChapter);
    scrubber.prop("hidden", false);
    paintScrubber();
}

//moves the label under the thumb and fills the bar up to it
function paintScrubber() {
    const input = $("#chapterRange");
    const min = Number(input.attr("min"));
    const max = Number(input.attr("max"));
    const pos = max > min ? (selectedChapter - min) / (max - min) : 0;

    $("#chapterScrubber")[0].style.setProperty("--pos", pos);
    $("#scrubberLabel").text("Chapter " + selectedChapter);
}

//warn when the chapter being looked at is past what the viewer has marked as read
function updateWarning() {
    const warning = $("#chapterWarning");
    if (!selectedBook || !selectedChapter) {
        warning.prop("hidden", true);
        return;
    }

    const mine = myShelves[selectedBook.id];
    let readUpTo = 0;
    if (mine && mine.shelf === "Read") readUpTo = Number.POSITIVE_INFINITY;
    else if (mine && mine.shelf === "Reading") readUpTo = mine.chapter;

    const show = selectedChapter > readUpTo;
    warning.text("Warning: You have not yet marked chapter " + selectedChapter + " as read").prop("hidden", !show);
}

//---------- building a post (same as the home page) ----------

function openPost(id) {
    window.location.href = "Post.html?id=" + id;
}

function buildPost(post, replyCount, myShelf) {
    const user = post.expand.user;
    const book = post.expand.book;

    //spoiler posts are only hidden from people who haven't read that far
    const hideSpoiler = shouldBlurSpoiler(post, myShelf);

    const article = $('<article class="post" tabindex="0" role="link"></article>')
        .attr("aria-label", "Open post: " + user.displayName + " on " + book.title)
        .on("click", function () {
            openPost(post.id);
        })
        .on("keydown", function (e) {
            if (e.key === "Enter" && e.target === this) {
                openPost(post.id);
            }
        });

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

    //post content (cover + text)
    const content = $('<div class="post-content"></div>').appendTo(article);
    $('<img class="post-cover">')
        .attr("src", pb.files.getURL(book, book.cover))
        .attr("alt", "Book cover for " + book.title)
        .appendTo(content);

    if (hideSpoiler) {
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