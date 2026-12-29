from datetime import date
from types import SimpleNamespace

from xigua.build import _related, _tag_index


def test_related_uses_shared_tags_then_date_then_original_order():
    def make(name, day, *tags):
        return SimpleNamespace(slug=name, tags=tags, date=date(2026, 1, day))

    posts = [make("self", 6, "x", "y"), make("first", 3, "y"), make("second", 3, "x"),
             make("both", 1, "x", "y"), make("newer", 4, "x"), make("none", 5)]
    buckets = {row["name"]: row["posts"] for row in _tag_index(posts)[0]}
    order = {post.slug: i for i, post in enumerate(posts)}
    assert _related(posts[0], buckets, order) == [posts[3], posts[4], posts[1]]
    assert _related(posts[-1], buckets, order) == []
