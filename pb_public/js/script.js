// character counter
$(document).ready(function () {
    const MAX_CHARS = 830;

    $('.compose-card').on('input', '.compose-textarea', function () {
        const $textarea = $(this);
        const $composeCard = $textarea.closest('.compose-card');
        const text = $textarea.val();
        const remainingChars = MAX_CHARS - text.length;
        const invalid = remainingChars < 0;

        // if no characters, remove counter
        if (text.length === 0) {
            $composeCard.find('.char-counter').remove();
            $textarea.removeClass('over-limit');
            if (typeof updateSubmitState === 'function') updateSubmitState();
            return;
        }

        // only add if doesn't already exist
        let $counter = $composeCard.find('.char-counter');
        if ($counter.length === 0) {
            $counter = $('<span class="char-counter"></span>');
            $textarea.after($counter);
        }

        $counter.text(invalid ? Math.abs(remainingChars) + ' characters over the limit' : text.length + '/' + MAX_CHARS)
            .toggleClass('error', invalid);

        $textarea.toggleClass('over-limit', invalid);

        // the Post button is decided in postcreation.js (book + chapter + text + under the limit)
        if (typeof updateSubmitState === 'function') updateSubmitState();
    });
});

// contains spoiler toggle
$(document).ready(function() {
    $('#spoilerCheckbox').on('change', function() {
        const $checkbox = $(this);
        const $footer = $checkbox.closest('.compose-footer');
        const $textarea = $footer.siblings('.compose-body').find('.compose-textarea');

        // remove existing notice if any
        $footer.siblings('.spoiler-notice').remove();

        // add notice and change color of textarea
        if($checkbox.is(':checked')) {
            $textarea.addClass('spoiler-marked');

            const $notice = $('<div class="spoiler-notice">This post will be hidden behind a spoiler warning.</div>');
            $footer.before($notice);
        }
        else {
            $textarea.removeClass('spoiler-marked');
        }

    });
});