import pytest

from app.tags import check_storable, unique_tags


def test_tags_unify_width_spaces_and_letter_case():
    assert unique_tags([" React ", "react", "ＲＥＡＣＴ", "写真"]) == ["React", "写真"]


@pytest.mark.parametrize("value", ["\x00", "\ud800"])
def test_unstorable_text_is_rejected(value):
    with pytest.raises(ValueError):
        check_storable(value)
