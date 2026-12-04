//PB_URL, pb, currentUser() and describeActionError() come from auth.js

let selectedBook = null;
let selectedChapter = null;
let editingPost = null;
let allBooks = null;
let isSubmitting = false;

$(document).ready(function () {
    setupBookPicker();
    setupChapterPicker();
    setupForm();
    updateSubmitState();

    const editId = new URLSearchParams(window.location.search).get("edit");
    if (editId) {
        loadPostForEdit(editId);
    }
});


function showComposeError(message) {
    $("#composeError").text(message).prop("hidden", !message);
}

//the warnings under the book and chapter buttons stay until each one is chosen,
//and the Post button stays greyed out until there's a book, a chapter AND some text
//(script.js adds the over-limit class when the text is too long)
function updateSubmitState() {
    $("#bookWarning").prop("hidden", !!selectedBook);
    $("#chapterWarning").prop("hidden", !!selectedChapter);

    const hasText = $("#composeText").val().trim().length > 0;
    const overLimit = $("#composeText").hasClass("over-limit");
    const ready = selectedBook && selectedChapter && hasText && !overLimit && !isSubmitting;
    $("#postSubmitBtn").prop("disabled", !ready);
}

//book picker
function setupBookPicker() {
    const dialog = document.getElementById("bookDialog");

    $("#selectBookBtn").on("click", function () {
        $("#bookSearch").val("");
        dialog.showModal();
        loadBooks();
    });

    //the X on the selected book
    $("#clearBookBtn").on("click", clearBook);

    $("#bookDialogClose").on("click", function () {
        dialog.close();
    });
    $(dialog).on("click", function (e) {
        if (e.target === dialog) dialog.close();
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

//list of book options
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
                chooseBook(book);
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

function chooseBook(book) {
    if (!selectedBook || selectedBook.id !== book.id) {
        resetChapterButton();
    }

    selectedBook = book;
    showSelectedBook(book);
    $("#selectChapterBtn").prop("disabled", false);
    document.getElementById("bookDialog").close();
    updateSubmitState();
}

//the X on the cover: go back to "no book chosen"
function clearBook() {
    selectedBook = null;

    $("#selectBookBtn")
        .removeClass("has-book")
        .removeAttr("aria-label")
        .empty()
        .append('<span id="selectBookLabel">Select Book</span><span class="select-book-plus">+</span>');
    $("#clearBookBtn").prop("hidden", true);

    //the chapter depends on the book, so it resets and locks again
    resetChapterButton();
    $("#selectChapterBtn").prop("disabled", true);

    updateSubmitState();
}


//chapter picker
function setupChapterPicker() {
    const dialog = document.getElementById("chapterDialog");

    $("#selectChapterBtn").on("click", function () {
        if (!selectedBook) return;
        renderChapterGrid();
        dialog.showModal();
    });

    $("#chapterDialogClose").on("click", function () {
        dialog.close();
    });

    $(dialog).on("click", function (e) {
        if (e.target === dialog) dialog.close();
    });

    $("#clearChapterBtn").on("click", clearChapter);
}

//chapter picker grid
function renderChapterGrid() {
    const grid = $("#chapterGrid").empty();
    const total = Math.floor(selectedBook.chapters) || 0;

    if (total < 1) {
        grid.append($('<p class="status-message"></p>').text("This book doesn't have a chapter count yet."));
        return;
    }

    for (let n = 1; n <= total; n++) {
        $('<button class="chapter-btn" type="button"></button>')
            .text(n)
            .toggleClass("is-selected", n === selectedChapter)
            .attr("aria-pressed", String(n === selectedChapter))
            .on("click", function () {
                chooseChapter(n);
            })
            .appendTo(grid);
    }
}

function chooseChapter(n) {
    showSelectedChapter(n);
    document.getElementById("chapterDialog").close();
    updateSubmitState();
}


//create or save form
function setupForm() {
    $("#composeText").on("input", updateSubmitState);

    $(".compose-card").on("submit", async function (e) {
        e.preventDefault();

        const me = currentUser();
        const text = $("#composeText").val().trim();
        if (!me || !selectedBook || !selectedChapter || !text || isSubmitting) return;

        isSubmitting = true;
        showComposeError("");
        $("#postSubmitBtn").prop("disabled", true).text(editingPost ? "Saving…" : "Posting…");

        const total = Math.floor(selectedBook.chapters) || 0;
        const fields = {
            text: text,
            chapter: selectedChapter,
            spoiler: $("#spoilerCheckbox").prop("checked"),
            status: total > 0 && selectedChapter >= total ? "Read" : "Reading",
        };

        try {
            let record;
            if (editingPost) {
                record = await pb.collection("posts").update(editingPost.id, fields);
            } else {
                //user info comes from login
                record = await pb.collection("posts").create(
                    Object.assign({ user: me.id, book: selectedBook.id }, fields)
                );
            }
            window.location.href = "Post.html?id=" + record.id;
        } catch (err) {
            console.error("Could not save post:", err);
            showComposeError(describeActionError(err, editingPost ? "save your changes" : "publish your post"));
            isSubmitting = false;
            $("#postSubmitBtn").text(editingPost ? "Save" : "Post");
            updateSubmitState();
        }
    });
}

//replace the select book button with selected cover
function showSelectedBook(book) {
    $("#selectBookBtn")
        .addClass("has-book")
        .attr("aria-label", book.title + " (change book)")
        .empty()
        .append(
            $('<img class="select-book-cover">')
                .attr("src", pb.files.getURL(book, book.cover))
                .attr("alt", "Book cover for " + book.title)
        );

    //the X is only for new posts, since the book can't be changed on an existing one
    $("#clearBookBtn").prop("hidden", !!editingPost);
}

//edit mode
async function loadPostForEdit(id) {
    document.title = "Edit Post — Inkwood";
    $("#postSubmitBtn").text("Save");

    //locked until we know the post exists and belongs to this user
    $("#composeText, #spoilerCheckbox, #selectBookBtn").prop("disabled", true);

    try {
        const post = await pb.collection("posts").getOne(id, { expand: "book" });
        const me = currentUser();

        if (!me || post.user !== me.id) {
            showComposeError("You can only edit your own posts.");
            return;
        }
        if (!post.expand || !post.expand.book) {
            showComposeError("Could not load the book for this post.");
            return;
        }

        editingPost = post;
        selectedBook = post.expand.book;
        selectedChapter = post.chapter;

        showSelectedBook(selectedBook);
        showSelectedChapter(post.chapter);
        $("#selectChapterBtn").prop("disabled", false);
        $("#composeText").val(post.text).prop("disabled", false);
        $("#spoilerCheckbox").prop("checked", !!post.spoiler).prop("disabled", false);
        //the book can't be swapped on an existing post, so that button stays locked

        updateSubmitState();
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load post for editing:", err);
        showComposeError(describeActionError(err, "load this post"));
    }
}

//show the chosen chapter on the button, with its X
function showSelectedChapter(n) {
    selectedChapter = n;
    $("#selectChapterBtn").text("Chapter " + n);
    $("#clearChapterBtn").prop("hidden", false);
}

//back to "no chapter chosen"
function resetChapterButton() {
    selectedChapter = null;
    $("#selectChapterBtn").text("+ Select Chapter");
    $("#clearChapterBtn").prop("hidden", true);
}

//the X next to the chapter
function clearChapter() {
    resetChapterButton();
    updateSubmitState();
}