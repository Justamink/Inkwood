$(document).ready(function () {

    // separate out parameters
    const params = new URLSearchParams(window.location.search);
    const query = (params.get('q') || '').trim();
    const $results = $('#searchResults');

    // keep what was searched in box after reloading
    $('#searchPostsInput').val(query);

    // if search matches
    if (query.toLowerCase() === 'gone girl') {

        // simulated results
        $results.html(`
            <article class="post" tabindex="0" role="link" aria-label="Open post: Leah Swanson-Perez on Gone Girl" onclick="window.location.href='Post.html'">
                <div class="post-top">
                    <div class="post-user">
                        <img class="header-avatar" src="Images/avatars/leahsp.png" alt="leah.isabel's profile picture" />
                        <div class="user-names">
                            <span class="display-name">Leah Swanson-Perez</span>
                            <span class="username">@leah.isabels</span>
                        </div>
                    </div>
                    <div class="book-info">
                        <h2 class="book-title">Gone Girl</h2>
                        <span class="book-author">Gillian Flynn</span>
                    </div>
                </div>
                <div class="post-content">
                    <img class="post-cover" src="Images/books/Gone_Girl.png" alt="Book cover for Gone Girl" />
                    <p class="post-text">
                        I cannot shut up about the narration in this book and the incredibly clever way the author is able to make you switch sides just by changing POVs.
                        Even in the beginning, you're in the mind if Nick so much you start to hope he "gets way with it" or comes out mostly unscathed, despite the walking red flag
                        he's shown to be. Then after Amy's reveal, it's really a toss up about who you're rooting for based solely on whose perspective you're reading at any given moment!
                    </p>
                </div>
            </article>
        `);
    } else {

        // error message
        const $error = $('<div class="no-results"></div>');
        $error.append($('<h2></h2>').text('No results found'));

        // use .text so that user can't inject html
        $error.append(
            $('<p></p>').text(
                query
                    ? 'Sorry, we couldn\'t find any posts matching "' + query + '". Try a different search.'
                    : 'Type a book title into the search box to get started.'
            )
        );
        $results.append($error);
    }
});