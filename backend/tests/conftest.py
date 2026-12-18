import os
from pathlib import Path
import tempfile

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Configure test environment before importing app modules
_TEMP_DIR = tempfile.mkdtemp(prefix="droplink_test_")
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TEMP_DIR) / 'test.db'}"
os.environ["STORAGE_BACKEND"] = "local"
os.environ["LOCAL_STORAGE_DIR"] = str(Path(_TEMP_DIR) / "objects")
os.environ["SECRET_KEY"] = "test-secret-key-at-least-32-characters-long"
os.environ["ALLOW_NEVER_EXPIRES"] = "true"
os.environ["RATE_LIMIT_VERIFY_PASSWORD_PER_MINUTE"] = "3"
os.environ["RATE_LIMIT_UPLOAD_PER_MINUTE"] = "50"
os.environ["MAX_FILE_SIZE_BYTES"] = str(2 * 1024 * 1024)  # 2 MB for fast tests

from app.config import get_settings
from app.database import Base, get_db
from app.main import create_app
from app.services.rate_limiter import rate_limiter

get_settings.cache_clear()
settings = get_settings()

test_engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False},
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def clean_db_and_limits():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    rate_limiter.reset()
    yield


@pytest.fixture
def client():
    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
