#!/bin/bash
set -e

# Load environment variables from .env file
if [ -f .env ]; then
  export $(cat .env | sed 's/#.*//g' | xargs)
fi

if [ -z "$DATABASE_URL" ]; then
  echo "Error: DATABASE_URL is not set. Please check your .env file."
  exit 1
fi

echo "Dumping production database to init/prod_dump.sql..."
docker run --rm -v "$(pwd)/init:/init" --env-file .env postgres:16 bash -c 'pg_dump "$DATABASE_URL"' > init/prod_dump.sql
echo "Dump complete."
