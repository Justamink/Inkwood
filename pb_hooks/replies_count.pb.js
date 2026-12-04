/// <reference path="../pb_data/types.d.ts" />

//keeps posts.commentCount equal to the real number of replies.
//it recounts instead of doing +1 / -1, so the number can't drift.
//(the helper is repeated in each handler on purpose: PocketBase hook handlers
//run in isolated contexts and can't see functions defined outside them)

onRecordAfterCreateSuccess((e) => {
    e.next();

    try {
        const postId = e.record.get("postId");
        const total = $app.countRecords("replies", $dbx.hashExp({ postId: postId }));
        const post = $app.findRecordById("posts", postId);
        post.set("commentCount", total);
        $app.saveNoValidate(post);
    } catch (err) {
        console.log("Could not update commentCount after a reply was created:", err);
    }
}, "replies");

onRecordAfterDeleteSuccess((e) => {
    e.next();

    try {
        const postId = e.record.get("postId");
        const total = $app.countRecords("replies", $dbx.hashExp({ postId: postId }));
        const post = $app.findRecordById("posts", postId);
        post.set("commentCount", total);
        $app.saveNoValidate(post);
    } catch (err) {
        //expected when a whole post is deleted and its replies are deleted with it
        console.log("Could not update commentCount after a reply was deleted:", err);
    }
}, "replies");