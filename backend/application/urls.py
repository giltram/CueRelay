from django.contrib import admin
from django.urls import path
from http_api.ass_views import import_ass, export_ass, empty_document, split_ass, local_styles, clipboard, inspect_ass
from http_api import identity_views as identity
from http_api import project_views as projects
from http_api import style_views as styles
from http_api import glossary_views as glossary
from http_api import speaker_rule_views as speaker_rules
from http_api import qc_rule_views as qc_rules
from http_api import settings_transfer_views as settings_transfer
from http_api.srt_views import import_srt, export_srt

urlpatterns = [
    *[path(prefix + '/settings-transfer/' + action, view)
      for prefix in ('api/me', 'api/organizations/<int:organization_id>',
                     'api/organizations/<int:organization_id>/projects/<int:project_id>')
      for action, view in (('export', settings_transfer.export), ('preview', settings_transfer.preview), ('apply', settings_transfer.apply))],
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/glossary/qc-snapshot', glossary.qc_snapshot),
    path('api/organizations/<int:organization_id>/qc-rules', qc_rules.organization_rules),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/qc-rules', qc_rules.project_rules),
    path('api/organizations/<int:organization_id>/speaker-rules', speaker_rules.organization_rules),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/speaker-rules', speaker_rules.project_rules),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/reference', projects.reference),
    path('api/srt/import', import_srt),
    path('api/srt/export', export_srt),
    path('api/organizations/<int:organization_id>/glossary', glossary.organization_glossary),
    path('api/organizations/<int:organization_id>/glossary/<uuid:table_id>/entries/<uuid:entry_id>', glossary.organization_entry),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/glossary', glossary.project_glossary),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/glossary/<uuid:table_id>/entries/<uuid:entry_id>', glossary.entry),
    path('api/ass/inspect', inspect_ass),
    path('api/ass/clipboard', clipboard),
    path('api/ass/styles', local_styles),
    path('api/organizations/<int:organization_id>/style-templates', styles.templates),
    path('api/organizations/<int:organization_id>/style-templates/<uuid:template_id>', styles.template_detail),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/styles', styles.project_styles),
    path('admin/', admin.site.urls),
    path('api/organizations/<int:organization_id>/projects', projects.project_list),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>', projects.project_detail),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/archive', projects.archive),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/restore', projects.restore),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/document', projects.document),
    path('api/organizations/<int:organization_id>/projects/<int:project_id>/split', projects.split_cue),
    path('api/ass/split', split_ass),
    path('api/ass/empty', empty_document),
    path('api/ass/import', import_ass),
    path('api/ass/export', export_ass),
    path('api/auth/session', identity.session),
    path('api/auth/login', identity.sign_in),
    path('api/auth/logout', identity.sign_out),
    path('api/auth/me', identity.me),
    path('api/auth/password', identity.password),
    path('api/me/settings', identity.personal_settings),
    path('api/me/handbook', identity.acknowledge_handbook),
    path('api/organizations', identity.organization_list),
    path('api/organizations/<int:organization_id>/member-permissions', identity.member_permissions),
    path('api/organizations/<int:organization_id>', identity.organization_detail),
    path('api/organizations/<int:organization_id>/members', identity.members),
    path('api/organizations/<int:organization_id>/members/<int:membership_id>', identity.member),
    path('api/organizations/<int:organization_id>/leave', identity.leave),
]
