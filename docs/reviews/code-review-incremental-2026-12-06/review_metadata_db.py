"""Independent real-PostgreSQL replay of the metadata write captured by settings-probe.mjs.
Uses a new PID-named Django test database in this review's disposable cluster.
"""
import sys, os, json
from pathlib import Path
sys.path.insert(0, '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/snapshot' + '/backend')
os.environ['DJANGO_SETTINGS_MODULE']='application.test_settings'
os.environ['CUERELAY_TEST_PGPORT']='52244'
os.environ['PYTHONDONTWRITEBYTECODE']='1'
import django
django.setup()
from django.test import TestCase
from django.test.runner import DiscoverRunner
from django.test import Client
from accounts.models import User
from organizations.services import create_organization
from projects.services import create_project,update_project
from projects.models import Project
class MetadataRaceReplay(TestCase):
 def test_actual_server_accepts_unreviewed_revision_from_ui(self):
  actor=User.objects.create_user('review-metadata-owner')
  org=create_organization('review-only',actor.pk)
  project=create_project(actor,org.pk,name='项目',description='保持说明',source=None,media={'sha256':'a'*64,'size':100,'duration_ms':5000})
  remote=update_project(actor,org.pk,project.pk,1,name='其他成员的新名称',description='保持说明')
  text=(Path('/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9')/'settings-probe.log').read_text()
  line=next(x.removeprefix('F2 reproduced ') for x in text.splitlines() if x.startswith('F2 reproduced '))
  body=json.loads(line)['write']
  self.assertEqual(body['revision'],remote.revision)
  client=Client(); client.force_login(actor)
  response=client.patch(f'/api/organizations/{org.pk}/projects/{project.pk}',body,content_type='application/json')
  self.assertEqual(response.status_code,200,response.content)
  project.refresh_from_db()
  self.assertEqual((project.name,project.revision),('本地新草稿',3))
  print('REPLAY',json.dumps({'request':body,'http_status':response.status_code,'persisted_name':project.name,'persisted_revision':project.revision},ensure_ascii=False))
if __name__=='__main__':
 sys.exit(bool(DiscoverRunner(verbosity=2,interactive=False).run_tests(['__main__'])))
