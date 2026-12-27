.PHONY: install serve ingest score propose seed skills docker test

install:
	pip install -r requirements.txt

serve:
	python run.py serve

ingest:
	python run.py ingest

score:
	python run.py score

propose:
	python run.py propose --min-score 45 --limit 10

seed:
	python run.py seed

skills:
	python run.py skills

docker:
	docker compose up --build

test:
	python -m pytest -q
