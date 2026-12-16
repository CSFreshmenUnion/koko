from alembic import context

from app.db import create_db_engine


engine = create_db_engine()
try:
    if context.is_offline_mode():
        context.configure(dialect_name=engine.dialect.name, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
    else:
        with engine.connect() as connection:
            context.configure(connection=connection)
            with context.begin_transaction():
                context.run_migrations()
finally:
    engine.dispose()
