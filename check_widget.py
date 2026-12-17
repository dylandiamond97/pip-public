#!/usr/bin/env python3
"""Run against a fresh iOS simulator only. Only the throwaway host includes the test hooks."""
import json, os, plistlib, shutil, subprocess, sys, tempfile, time, uuid, zipfile
from pathlib import Path

base=Path(__file__).resolve().parent
out=base/'SimulatorResults'
def run(*args, capture=True, timeout=180):
    result=subprocess.run(list(map(str,args)), check=True, timeout=timeout, text=True, stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else ''
def sim(*args, **kw): return run('xcrun','simctl',*args,**kw)

def prepare(temp):
    project=temp/'Project'
    if (base/'Project').is_dir():
        shutil.copytree(base/'Project',project)
    else:
        with zipfile.ZipFile(base/'NursingSource.zip') as z:
            z.extractall(temp)
    host=project/'ios/PipApp.swift'
    source=host.read_text()
    widget=(project/'widget/PipSideWidget.swift').read_text()
    view=widget.split('@main')[0].replace('private var compact: Bool { family == .systemSmall }','var labSmall: Bool = false\n    private var compact: Bool { labSmall }')
    # The simulator host needs a normal background outside the WidgetKit container.
    view=view.replace('.containerBackground(for: .widget)', '.background')
    source=source.replace('            LocalTracker(launch: launch)', '''            if ProcessInfo.processInfo.arguments.contains("--nursing-gallery") {
                NursingGallery()
            } else {
                LocalTracker(launch: launch)''').replace('                    launch = Launch(target: url.lastPathComponent)','                    launch = Launch(target: url.lastPathComponent)\n                }')
    source=source.replace('            ready = true','            ready = true\n            startLab()').replace('        pending = nil','        pending = nil\n        checkLink(request.target)')
    assert 'startLab()' in source and 'NursingGallery()' in source and 'labSmall' in view
    host.write_text(source+'\n'+view+'\n'+(base/'SimulatorChecks.swift').read_text())
    return project

def device():
    listing=json.loads(sim('list','devices','available','--json'))['devices']
    runtime_ids=sorted([k for k in listing if '.iOS-' in k and any(d['name'].startswith('iPhone') for d in listing[k])],
                       key=lambda k:tuple(map(int,k.split('.iOS-')[-1].split('-'))), reverse=True)
    for rt in runtime_ids:
        if int(rt.split('.iOS-')[-1].split('-')[0])<17: continue
        candidates=[d for d in listing[rt] if d['name'].startswith('iPhone') and d.get('deviceTypeIdentifier') and 'SE' not in d['name']]
        if candidates:
            d=next((x for x in candidates if x['name'].endswith(' Pro')),candidates[0])
            print('Using',d['name'],rt,flush=True)
            return d['deviceTypeIdentifier'],rt
    raise RuntimeError('Install an iOS 17+ simulator and create an iPhone in Xcode first.')

def exercise(udid, project, temp):
    app_id='com.example.nursinglab'
    sim('boot',udid)
    if not os.environ.get('CI'): run('open','-a','Simulator','--args','-CurrentDeviceUDID',udid)
    sim('bootstatus',udid,'-b',timeout=280)
    print('Building app and extension',flush=True)
    build=['xcodebuild','-project',str(project/'Pip.xcodeproj'),'-scheme','Pip','-configuration','Debug',
           '-destination','platform=iOS Simulator,id='+udid,'-derivedDataPath',str(temp/'build'),
           'PIP_APP_ID='+app_id,'-quiet','build']
    run(*build,capture=False,timeout=420)
    product=temp/'build/Build/Products/Debug-iphonesimulator/Pip.app'
    ext=product/'PlugIns/PipNursing.appex'
    for bundle,ident in [(product,app_id),(ext,app_id+'.Nursing')]:
        info=plistlib.loads((bundle/'Info.plist').read_bytes())
        assert info['CFBundleIdentifier']==ident and info['PipGroup']=='group.'+app_id
        assert (bundle/info['CFBundleExecutable']).is_file()
    print('PASS built and embedded the native extension; App Group identifiers match',flush=True)
    sim('install',udid,product)
    data=Path(sim('get_app_container',udid,app_id,'data'))/'Documents'
    def check(key):
        f=data/('test-'+key+'.txt')
        for _ in range(120):
            if f.exists():
                result=f.read_text()
                if result!='ok': raise RuntimeError(key+' '+result)
                print('PASS',key,flush=True)
                return
            time.sleep(.5)
        raise TimeoutError('No result from '+key)
    def launch(task,*args):
        os.environ['SIMCTL_CHILD_NURSING_TEST']=task
        try: sim('launch','--terminate-running-process',udid,app_id,*args)
        finally: os.environ.pop('SIMCTL_CHILD_NURSING_TEST',None)
    def screenshot(label):
        time.sleep(1)
        sim('io',udid,'screenshot',out/(label+'.png'))
    try:
        launch('seed')
        check('seed')
        screenshot('nursing-after-bottle')
        launch('reload')
        check('reload')
        for side in ['left','right','bottle']:
            sim('openurl',udid,'pipbaby://feed/'+side)
            check('reload-'+side)
        launch('active')
        check('active')
        sim('openurl',udid,'pipbaby://feed/right')
        check('active-right')
        screenshot('active-timer')
        launch('gallery','--nursing-gallery')
        time.sleep(3)
        for mode in ['light','dark']:
            sim('ui',udid,'appearance',mode)
            screenshot('widget-view-'+mode)
        print('PASS simulator app checks. Gallery images are SwiftUI host previews. SpringBoard placement is a manual check.',flush=True)
        (out/'result.txt').write_text('PASS: app, extension, shared snapshot, nursing controls and link destinations. Home Screen placement remains manual.\n')
    except Exception:
        screenshot('failure')
        raise

def main():
    if sys.platform!='darwin':
        sys.exit('Requires macOS with Xcode and an installed iPhone simulator.')
    print(run('xcodebuild','-version'),flush=True)
    out.mkdir(exist_ok=True)
    (out/'result.txt').write_text('Incomplete. See console for details.\n')
    with tempfile.TemporaryDirectory(prefix='nursing-widget-') as temp:
        project=prepare(Path(temp))
        kind,rt=device()
        udid=sim('create','Nursing Lab '+uuid.uuid4().hex[:7],kind,rt)
        uuid.UUID(udid)
        try: exercise(udid,project,Path(temp))
        finally:
            subprocess.run(['xcrun','simctl','shutdown',udid],check=False)
            sim('delete',udid)
if __name__=='__main__': main()
