//shelves page (Shelves.html)
//PB_URL, pb, currentUser() and describeActionError() come from auth.js, which has to load before this file

//order the shelves are shown on the page
const SHELF_DISPLAY = ["Reading", "Want to Read", "Read"];
//order of the choices when adding or moving a book
const SHELF_CHOICES = ["Want to Read", "Reading", "Read"];
const SHELF_TITLES = {
    "Reading": "Currently Reading",
    "Want to Read": "Want to Read",
    "Read": "Read",
};
const EMPTY_TEXT = {
    "Reading": "You aren't reading anything yet.",
    "Want to Read": "Nothing on your want to read shelf yet.",
    "Read": "You haven't finished any books yet.",
};

let items = []; //the logged-in user's shelf_items records, each with expand.book
let allBooks = null; //cached after the first time the book list loads
let openShelfName = null; //which shelf the big pop up is showing
let isSaving = false;
let addTargetShelf = null; //set when a shelf's + button opened the book picker, null for the top "Add a book" button

$(document).ready(function () {
    setupDialogs();
    setupCarouselArrows();
    setupAddBook();

    $("[data-open]").on("click", function () {
        openShelfList($(this).attr("data-open"));
    });

    loadShelves();
});

//---------- helpers ----------

//shows (or clears) the error line on the page and inside the shelf pop up
function showError(message) {
    $("#shelvesError, #shelfListError").text(message).prop("hidden", !message);
}

function shelfItems(shelf) {
    return items.filter(function (item) {
        return item.shelf === shelf;
    });
}

function findItemForBook(bookId) {
    return items.find(function (item) {
        return item.book === bookId;
    });
}

function totalChapters(book) {
    return Math.floor(book.chapters) || 0;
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

//---------- pop up basics ----------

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

//---------- loading and drawing the shelves ----------

async function loadShelves() {
    try {
        //the API rules only return this user's own records
        const records = await pb.collection("shelf_items").getFullList({
            sort: "-created",
            expand: "book",
        });

        items = records.filter(function (record) {
            if (!record.expand || !record.expand.book) {
                console.warn("Skipping shelf item " + record.id + ": book did not expand. Check the View API rule on books.", record);
                return false;
            }
            return true;
        });
        renderAll();
    } catch (err) {
        if (err && err.isAbort) return;
        console.error("Could not load shelves:", err);
        showError(describeActionError(err, "load your shelves"));
        $(".carousel-scroll[data-shelf]").empty();
    }
}

function renderAll() {
    renderCarousels();
    if (openShelfName && document.getElementById("shelfListDialog").open) {
        renderShelfList();
    }
}

function renderCarousels() {
    SHELF_DISPLAY.forEach(function (shelf) {
        const scroll = $('.carousel-scroll[data-shelf="' + shelf + '"]').empty();
        const mine = shelfItems(shelf);
        $('[data-count="' + shelf + '"]').text(mine.length);

        if (mine.length === 0) {
            scroll.append($('<p class="shelf-empty"></p>').text(EMPTY_TEXT[shelf]));
            return;
        }

        mine.forEach(function (item) {
            const book = item.expand.book;
            $('<button class="shelf-cover-btn" type="button"></button>')
                .attr("aria-label", "Open the " + SHELF_TITLES[shelf] + " shelf (" + book.title + ")")
                .on("click", function () {
                    openShelfList(shelf);
                })
                .append(
                    $('<img class="carousel-cover">')
                        .attr("src", pb.files.getURL(book, book.cover))
                        .attr("alt", "Book cover for " + book.title)
                )
                .appendTo(scroll);
        });
    });
}

//---------- the full shelf pop up ----------

function openShelfList(shelf) {
    openShelfName = shelf;
    showError("");
    renderShelfList();
    document.getElementById("shelfListDialog").showModal();
}

function renderShelfList() {
    $("#shelfListTitle").text(SHELF_TITLES[openShelfName]);

    const list = $("#shelfList").empty();
    const mine = shelfItems(openShelfName);

    if (mine.length === 0) {
        $('<li class="status-message"></li>').text(EMPTY_TEXT[openShelfName]).appendTo(list);
        return;
    }

    mine.forEach(function (item) {
        list.append(buildShelfRow(item));
    });
}

function actionButton(label, book, handler, extraClass) {
    return $('<button class="shelf-action-btn" type="button"></button>')
        .addClass(extraClass || "")
        .text(label)
        .attr("aria-label", label + ": " + book.title)
        .on("click", handler);
}

function buildShelfRow(item) {
    const book = item.expand.book;
    const row = $('<li class="shelf-row"></li>');

    $('<img class="shelf-row-cover">')
        .attr("src", pb.files.getURL(book, book.cover))
        .attr("alt", "Book cover for " + book.title)
        .appendTo(row);

    const info = $('<div class="shelf-row-info"></div>').appendTo(row);
    $('<span class="picker-item-title"></span>').text(book.title).appendTo(info);
    $('<span class="picker-item-author"></span>').text(book.author).appendTo(info);

    //details depend on the shelf
    if (item.shelf === "Reading") {
        const total = totalChapters(book);
        const chapterText = item.chapter > 0 ? "Chapter " + item.chapter + (total ? " of " + total : "") : "Not started yet";
        $('<span class="shelf-detail"></span>').text(chapterText).appendTo(info);

        if (total > 0) {
            const percent = Math.min(100, Math.round((item.chapter / total) * 100));
            const bar = $('<div class="shelf-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100"></div>')
                .attr("aria-valuenow", percent)
                .attr("aria-label", "Reading progress")
                .appendTo(info);
            $('<div class="shelf-progress-fill"></div>').css("width", percent + "%").appendTo(bar);
        }
    } else if (item.shelf === "Read") {
        const ratingLine = $('<div class="shelf-detail shelf-rating-line"></div>').appendTo(info);
        if (item.rating > 0) {
            ratingLine.append(buildStars(item.rating));
            $("<span></span>").text(item.rating + " / 5").appendTo(ratingLine);
        } else {
            ratingLine.text("Not rated");
        }
        const finished = formatDate(item.finishedDate);
        if (finished) {
            $('<span class="shelf-detail"></span>').text("Finished " + finished).appendTo(info);
        }
    }

    //actions
    const actions = $('<div class="shelf-row-actions"></div>').appendTo(info);

    if (item.shelf === "Reading") {
        actionButton("Update progress", book, function () {
            updateProgress(item);
        }).appendTo(actions);
        actionButton("I've finished this book", book, function () {
            applyShelf(book, "Read", item);
        }, "is-primary").appendTo(actions);
    }
    if (item.shelf === "Read") {
        actionButton(item.rating > 0 ? "Edit rating" : "Rate", book, function () {
            editRating(item);
        }).appendTo(actions);
    }

    actionButton("Move", book, function () {
        askShelf(book, item);
    }).appendTo(actions);
    actionButton("Remove", book, function () {
        removeItem(item);
    }, "is-danger").appendTo(actions);

    return row;
}

//---------- saving to PocketBase ----------

//creates the record (no item yet) or updates it, then redraws
//returns true if it worked
async function writeItem(book, item, fields, action) {
    if (isSaving) return false;
    isSaving = true;
    showError("");

    try {
        let record;
        if (item) {
            record = await pb.collection("shelf_items").update(item.id, fields);
        } else {
            const me = currentUser();
            if (!me) throw { status: 401 };
            //the user comes from the log in, not from anything typed on the page
            record = await pb.collection("shelf_items").create(
                Object.assign({ user: me.id, book: book.id }, fields)
            );
        }

        record.expand = { book: book };
        items = items.filter(function (i) {
            return i.id !== record.id;
        });
        items.unshift(record);
        renderAll();
        return true;
    } catch (err) {
        console.error("Could not save shelf item:", err);
        showError(describeActionError(err, action));
        return false;
    } finally {
        isSaving = false;
    }
}

//put a book on a shelf (a new item, or move an existing one), asking for a
//chapter (Reading) or an optional rating (Read) first
async function applyShelf(book, shelf, item) {
    const total = totalChapters(book);
    const fields = { shelf: shelf, chapter: 0, rating: 0, finishedDate: "" };

    if (shelf === "Reading") {
        const start = item && item.shelf === "Reading" ? item.chapter : 0;
        const chapter = await pickChapter(book, start);
        if (chapter === undefined) return; //cancelled
        fields.chapter = chapter;
    } else if (shelf === "Read") {
        const rating = await pickRating(book, 0, "finish");
        if (rating === undefined) return; //cancelled
        fields.rating = rating || 0; //0 means not rated
        fields.chapter = total;
        fields.finishedDate = new Date().toISOString();
    }

    await writeItem(book, item, fields, item ? "move this book" : "add this book");
}

async function updateProgress(item) {
    const book = item.expand.book;
    const chapter = await pickChapter(book, item.chapter);
    if (chapter === undefined || chapter === item.chapter) return;
    await writeItem(book, item, { chapter: chapter }, "update your progress");
}

async function editRating(item) {
    const book = item.expand.book;
    const rating = await pickRating(book, item.rating, "edit");
    if (rating === undefined) return;
    await writeItem(book, item, { rating: rating || 0 }, "save your rating");
}

async function removeItem(item) {
    const book = item.expand.book;
    if (!window.confirm("Remove \"" + book.title + "\" from your shelves?")) return;
    if (isSaving) return;
    isSaving = true;
    showError("");

    try {
        await pb.collection("shelf_items").delete(item.id);
        items = items.filter(function (i) {
            return i.id !== item.id;
        });
        renderAll();
    } catch (err) {
        console.error("Could not remove shelf item:", err);
        showError(describeActionError(err, "remove this book"));
    } finally {
        isSaving = false;
    }
}

//---------- add a book (book picker) ----------

//shelf = a shelf name to add straight to that shelf, or null to ask which shelf afterwards
function openBookPicker(shelf) {
    addTargetShelf = shelf;
    $("#bookDialogTitle").text(shelf ? "Add to " + SHELF_TITLES[shelf] : "Select a book");
    $("#bookSearch").val("");
    document.getElementById("bookDialog").showModal();
    loadBooks();
}

function setupAddBook() {
    $("#addBookBtn").on("click", function () {
        openBookPicker(null);
    });

    //the + button on each shelf
    $("[data-add]").on("click", function () {
        openBookPicker($(this).attr("data-add"));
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
        const existing = findItemForBook(book.id);
        const alreadyHere = !!(addTargetShelf && existing && existing.shelf === addTargetShelf);
        const btn = $('<button class="picker-item" type="button"></button>')
            .prop("disabled", alreadyHere)
            .on("click", function () {
                document.getElementById("bookDialog").close();
                if (addTargetShelf) {
                    //came from a shelf's + button: skip the shelf choice (moves it if it's on another shelf)
                    applyShelf(book, addTargetShelf, existing);
                } else {
                    askShelf(book, existing);
                }
            })
            .appendTo(item);

        $('<img class="picker-cover">')
            .attr("src", pb.files.getURL(book, book.cover))
            .attr("alt", "")
            .appendTo(btn);

        const info = $('<span class="picker-item-info"></span>').appendTo(btn);
        $('<span class="picker-item-title"></span>').text(book.title).appendTo(info);
        $('<span class="picker-item-author"></span>').text(book.author).appendTo(info);

        //a book can only be on one shelf, so say where it already is
        if (alreadyHere) {
            $('<span class="picker-item-shelf"></span>').text("Already on this shelf").appendTo(info);
        } else if (existing) {
            $('<span class="picker-item-shelf"></span>').text("On your " + SHELF_TITLES[existing.shelf] + " shelf").appendTo(info);
        }
    });
}

//---------- choose a shelf pop up (add or move) ----------

function askShelf(book, item) {
    const dialog = document.getElementById("shelfDialog");
    $("#shelfDialogTitle").text(item ? "Move to…" : "Add to a shelf");
    $("#shelfDialogBook").text(book.title + " by " + book.author);

    const box = $("#shelfChoices").empty();
    SHELF_CHOICES.forEach(function (shelf) {
        if (item && item.shelf === shelf) return; //it's already there
        $('<button class="shelf-choice-btn" type="button"></button>')
            .text(shelf)
            .on("click", function () {
                dialog.close();
                applyShelf(book, shelf, item);
            })
            .appendTo(box);
    });

    dialog.showModal();
}

//---------- chapter pop up ----------

//resolves with the chapter number (0 = not started), or undefined if cancelled
function pickChapter(book, current) {
    return new Promise(function (resolve) {
        const dialog = document.getElementById("chapterDialog");
        const total = totalChapters(book);
        let result; //stays undefined if the pop up is just closed

        $("#chapterDialogBook").text(book.title + (total ? " (" + total + " chapters)" : ""));

        function choose(n) {
            result = n;
            dialog.close();
        }

        $("#chapterNone")
            .off("click")
            .on("click", function () {
                choose(0);
            })
            .toggleClass("is-primary", current === 0);

        const grid = $("#chapterGrid").empty();
        if (total < 1) {
            grid.append($('<p class="status-message"></p>').text("This book doesn't have a chapter count yet."));
        }
        for (let n = 1; n <= total; n++) {
            $('<button class="chapter-btn" type="button"></button>')
                .text(n)
                .toggleClass("is-selected", n === current)
                .attr("aria-pressed", String(n === current))
                .on("click", function () {
                    choose(n);
                })
                .appendTo(grid);
        }

        $(dialog)
            .off("close.pick")
            .one("close.pick", function () {
                resolve(result);
            });
        dialog.showModal();
    });
}

//---------- rating pop up (half stars) ----------

//resolves with a rating (0.5 to 5), null for "no rating", or undefined if cancelled
//mode "finish" = marking a book Read (rating is optional), "edit" = changing a rating
function pickRating(book, current, mode) {
    return new Promise(function (resolve) {
        const dialog = document.getElementById("ratingDialog");
        let value = current || 0;
        let result; //undefined = cancelled

        $("#ratingBook").text(book.title + " by " + book.author);
        $("#ratingIntro").text(
            mode === "finish" ? "You finished it! Want to rate it? You can skip this." : "Pick a rating from half a star to five stars."
        );
        $("#ratingDialogTitle").text(mode === "finish" ? "Rate this book?" : "Your rating");

        //build the star picker: the stars, plus ten invisible half-star buttons on top
        const picker = $("#ratingPicker").empty();
        const stars = $('<div class="shelf-stars star-picker"></div>').appendTo(picker);
        $('<span class="stars-bg" aria-hidden="true">★★★★★</span>').appendTo(stars);
        $('<span class="stars-fg" aria-hidden="true">★★★★★</span>').appendTo(stars);
        const halves = $('<div class="star-halves"></div>').appendTo(stars);

        function paint(v) {
            stars[0].style.setProperty("--rating", (v / 5) * 100 + "%");
        }
        function showValue() {
            paint(value);
            $("#ratingValue").text(value > 0 ? value + " out of 5" : "No rating yet");
            $("#ratingSave").prop("disabled", value <= 0);
        }

        for (let i = 1; i <= 10; i++) {
            const v = i / 2;
            $('<button class="star-half" type="button"></button>')
                .attr("aria-label", v + (v === 1 ? " star" : " stars"))
                .on("mouseenter focus", function () {
                    paint(v);
                })
                .on("click", function () {
                    value = v;
                    showValue();
                })
                .appendTo(halves);
        }
        halves.on("mouseleave focusout", showValue);
        showValue();

        $("#ratingSave")
            .off("click")
            .on("click", function () {
                if (value <= 0) return;
                result = value;
                dialog.close();
            });

        const skip = $("#ratingSkip");
        skip.text(mode === "finish" ? "Skip rating" : "Remove rating")
            .prop("hidden", mode !== "finish" && !(current > 0))
            .off("click")
            .on("click", function () {
                result = null;
                dialog.close();
            });

        $(dialog)
            .off("close.pick")
            .one("close.pick", function () {
                resolve(result);
            });
        dialog.showModal();
    });
}