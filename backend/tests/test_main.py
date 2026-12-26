def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_example(client):
    response = client.get("/api/example")

    assert response.status_code == 200
    assert response.json() == {"message": "Project Management API"}


def test_root_serves_html(client):
    response = client.get("/")

    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Project Management MVP" in response.text
