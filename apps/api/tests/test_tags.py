from app.tags import unique_tags


def test_tags_unify_width_spaces_and_letter_case():
    assert unique_tags([" React ", "react", "ＲＥＡＣＴ", "写真"]) == ["React", "写真"]
