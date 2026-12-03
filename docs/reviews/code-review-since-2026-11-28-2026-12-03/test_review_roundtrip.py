import json
from copy import deepcopy
from pathlib import Path
from django.test import TestCase
from accounts.models import User
from organizations.services import create_organization
from projects.services import create_project, save_document
class ReviewRoundTrip(TestCase):
 def test_jsonb_reorders_new_project_cue(self):
  actor=User.objects.create_user('review-synthetic')
  org=create_organization('review-synthetic',actor.pk)
  project=create_project(actor,org.pk,name='review-synthetic',description='',media={'sha256':'a'*64,'size':100,'duration_ms':5000},source=None)
  before=deepcopy(project.document)
  before['cues'][0]['text']='synthetic review body'
  save_document(actor,org.pk,project.pk,1,before)
  project.refresh_from_db()
  after=project.document
  self.assertEqual(before,after)
  self.assertNotEqual(json.dumps(before['cues'][0]),json.dumps(after['cues'][0]))
  Path('/private/tmp/cuerelay-review-20261203-qrd_n9ur/jsonb-key-order.json').write_text(json.dumps({'semantic_equality':before==after,'before_cue_keys':list(before['cues'][0]),'after_cue_keys':list(after['cues'][0]),'before_style_keys':list(before['styles'][0]),'after_style_keys':list(after['styles'][0])},indent=2))
