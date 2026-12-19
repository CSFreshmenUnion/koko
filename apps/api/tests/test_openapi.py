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
        ("/api/v1/activity-ranking", "get"),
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


def test_all_openapi_operations_enforce_auth_and_error_contract():
    with TestClient(app) as client:
        response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    paths = spec["paths"]

    for path, methods in paths.items():
        for method, operation in methods.items():
            responses = operation["responses"]
            assert "422" not in responses, f"{method.upper()} {path} exposes 422 in OpenAPI"
            if path.startswith("/api/v1/"):
                assert {"HTTPBearer": []} in operation.get("security", []), (
                    f"{method.upper()} {path} is missing HTTPBearer security"
                )
            for status_code, detail in responses.items():
                if status_code.startswith(("4", "5")):
                    schema = detail["content"]["application/json"]["schema"]
                    assert schema["$ref"] == "#/components/schemas/ErrorResponse", (
                        f"{method.upper()} {path} {status_code} does not reference ErrorResponse"
                    )

    for required_path, required_method in [
        ("/api/ready", "get"),
        ("/api/v1/orgs/{organization_id}/me", "get"),
        ("/api/v1/account/organizations", "get"),
        ("/api/v1/account/organizations", "post"),
        ("/api/v1/orgs/{organization_id}/administration", "get"),
        ("/api/v1/orgs/{organization_id}/activity-ranking", "get"),
        ("/api/v1/orgs/{organization_id}/invite-code", "post"),
        ("/api/v1/orgs/{organization_id}/administrators/{member_id}", "put"),
    ]:
        assert required_method in paths[required_path]


def test_all_request_body_schemas_forbid_additional_properties():
    with TestClient(app) as client:
        spec = client.get("/api/v1/openapi.json").json()
    schemas = spec["components"]["schemas"]
    checked = set()
    for path, methods in spec["paths"].items():
        for method, operation in methods.items():
            body = operation.get("requestBody")
            if not body:
                continue
            if "application/json" not in body["content"]:
                assert path.endswith('/icon') and method == 'put'
                assert set(body['content']) == {'image/png', 'image/jpeg', 'image/webp'}
                continue
            ref = body["content"]["application/json"]["schema"]["$ref"]
            schema_name = ref.removeprefix("#/components/schemas/")
            checked.add(schema_name)
            assert schemas[schema_name].get("additionalProperties") is False, (
                f"{method.upper()} {path} schema {schema_name} must set additionalProperties=false"
            )
    assert "JoinOrganizationRequest" in checked
