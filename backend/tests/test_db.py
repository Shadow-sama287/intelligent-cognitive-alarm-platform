if __name__ == "__main__":
    from app.db.session import engine, Base
    import app.db.base  # noqa: F401

    print("Creating tables in PostgreSQL...")
    Base.metadata.create_all(bind=engine)
    print("Tables created successfully!")