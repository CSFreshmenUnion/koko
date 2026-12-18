"""Issue #32: two members of one organization keep a conversation, and a third member elsewhere cannot see it.

Tokens are checked by the same local stand-in for Supabase Auth as test_mvp_flow, so this does not
prove that real Supabase or Google sign-in works.
"""

from test_mvp_flow import POSTS, assert_error, auth_users, ids, join, mvp  # noqa: F401  (pytest fixtures)


def test_conversation_survives_refetch_and_stays_inside_the_organization(mvp):
    a, b, c = (mvp.session() for _ in range(3))
    code, other_code = mvp.invite("検証団体A"), mvp.invite("検証団体C")
    join(a, code, "検証A")
    join(b, code, "検証B")
    join(c, other_code, "検証C")

    root = a.post(POSTS, {"title": "写真の整理", "body": "撮った写真を日付で分けたい", "tags": ["写真"]})
    other = b.post(POSTS, {"body": "写真の名前を一括で変えた", "tags": ["写真"]})

    # B reads A's post, and sees why B's own post is related to it.
    assert root["id"] in ids(b.get(POSTS))
    assert [item["post"]["id"] for item in a.get(f"{POSTS}/{root['id']}/related")] == [other["id"]]
    assert a.get(f"{POSTS}/{root['id']}/related")[0]["reason"] == {"commonTags": ["写真"]}

    reply = b.post(POSTS, {"body": "フォルダを日付で作るといいよ", "replyToId": root["id"]})
    answer = a.post(POSTS, {"body": "ありがとう、試してみる", "replyToId": reply["id"]})
    assert answer["rootPostId"] == root["id"]

    # Likes on the first post and on a reply.
    assert b.request("PUT", f"{POSTS}/{root['id']}/like") == {"likeCount": 1, "likedByMe": True}
    assert b.request("PUT", f"{POSTS}/{root['id']}/like") == {"likeCount": 1, "likedByMe": True}
    assert a.request("PUT", f"{POSTS}/{reply['id']}/like") == {"likeCount": 1, "likedByMe": True}

    # Reopening: every value is read again from the database.
    for viewer, liked_root, liked_reply in ((a, False, True), (b, True, False)):
        first = viewer.get(f"{POSTS}/{root['id']}")
        assert (first["replyCount"], first["likeCount"], first["likedByMe"]) == (2, 1, liked_root)
        in_feed = next(post for post in viewer.get(POSTS)["items"] if post["id"] == root["id"])
        assert (in_feed["replyCount"], in_feed["likeCount"]) == (2, 1)
        thread = viewer.get(f"{POSTS}/{root['id']}/replies")
        assert ids(thread) == [reply["id"], answer["id"]]
        assert (thread["items"][0]["likeCount"], thread["items"][0]["likedByMe"]) == (1, liked_reply)
        assert thread["items"][0]["replyCount"] == 1
        # From the last reply back to the first post.
        last = viewer.get(f"{POSTS}/{answer['id']}")
        assert (last["replyToId"], last["rootPostId"]) == (reply["id"], root["id"])
        assert viewer.get(f"{POSTS}/{last['rootPostId']}")["id"] == root["id"]

    # C, in another organization, cannot see, like or answer any of it.
    assert c.get(POSTS)["items"] == []
    assert c.get(f"{POSTS}?q=写真")["items"] == []
    for post in (root, reply, answer):
        assert_error(c.get(f"{POSTS}/{post['id']}", 404), "NOT_FOUND")
        assert_error(c.request("PUT", f"{POSTS}/{post['id']}/like", 404), "NOT_FOUND")
        assert_error(c.request("DELETE", f"{POSTS}/{post['id']}/like", 404), "NOT_FOUND")
    assert a.get(f"{POSTS}/{root['id']}")["likeCount"] == 1

    # Unliking is kept too.
    assert b.request("DELETE", f"{POSTS}/{root['id']}/like") == {"likeCount": 0, "likedByMe": False}
    assert a.get(f"{POSTS}/{root['id']}")["likeCount"] == 0


def test_a_new_organization_starts_empty(mvp):
    a = mvp.session()
    join(a, mvp.invite("空の団体"), "最初の人")
    assert a.get(POSTS) == {"items": [], "nextCursor": None}
    assert a.get(f"{POSTS}?tag=写真") == {"items": [], "nextCursor": None}
