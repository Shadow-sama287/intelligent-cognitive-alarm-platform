from pymongo import MongoClient
from pymongo.errors import ConfigurationError
from app.core.config import settings

class MongoDBClient:
    def __init__(self):
        self.client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=3000)
        try:
            self.db = self.client.get_default_database()
        except ConfigurationError:
            self.db = self.client[settings.MONGODB_DB_NAME]

    def get_collection(self, collection_name: str):
        return self.db[collection_name]

mongo_client = MongoDBClient()

def get_mongo_db():
    return mongo_client.db