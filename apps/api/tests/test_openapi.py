from fastapi.testclient import TestClient

from app.main import app


def test_openapi_describes_authentication_and_error_responses():
    with TestClient(app) as client:
        response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    assert spec["components"]["securitySchemes"]["HTTPBearer"]["scheme"] == "bearer"
    paths = spec["paths"]
    for path, method in [
        ("/api/v1/organizations/join", "post"),
        ("/api/v1/posts", "post"),
        ("/api/v1/posts", "get"),
        ("/api/v1/posts/{post_id}", "get"),
        ("/api/v1/posts/{post_id}/replies", "get"),
        ("/api/v1/posts/{post_id}/related", "get"),
    ]:
        operation = paths[path][method]
        assert {"HTTPBearer": []} in operation["security"]
        assert "422" not in operation["responses"]
        for status in ("400", "401", "404", "503"):
            response_body = operation["responses"][status]["content"]["application/json"]
            assert response_body["schema"]["$ref"] == "#/components/schemas/ErrorResponse"
    join_responses = paths["/api/v1/organizations/join"]["post"]["responses"]
    assert "Retry-After" in join_responses["429"]["headers"]
    field_operation = paths["/api/v1/posts/field"]["get"]
    assert {"HTTPBearer": []} in field_operation["security"]
    assert "422" not in field_operation["responses"]
    for status in ("400", "401", "403", "503"):
        response_body = field_operation["responses"][status]["content"]["application/json"]
        assert response_body["schema"]["$ref"] == "#/components/schemas/ErrorResponse"
