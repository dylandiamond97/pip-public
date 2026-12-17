
// Linked to the host only for the temporary simulator build.
#if targetEnvironment(simulator)
extension TrackerController {
    private func recordCheck(_ key: String, _ result: String) {
        let base = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? Data(result.utf8).write(to: base.appendingPathComponent("test-" + key + ".txt"), options: .atomic)
    }

    func startLab() {
        guard let task = ProcessInfo.processInfo.environment["NURSING_TEST"] else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
            guard let self = self else { return }
            self.web.callAsyncJavaScript("""
                const check=(condition,message)=>{if(!condition) throw Error(message)};
                const active=()=>state.entries.find(e=>e.kind==='nurse'&&running(e));
                if (task==='seed') {
                    check(state.entries.length===0,'Expected an empty simulator');
                    await handle('start:Left');
                    check(active()?.type==='Left','Left did not start');
                    await new Promise(r=>setTimeout(r,80));
                    await handle('switch:'+active().id);
                    check(active()?.type==='Right','Right did not start');
                    await new Promise(r=>setTimeout(r,80));
                    await handle('stop:'+active().id);
                    check(!active(),'Timer did not stop');
                    check(Pip.feedStarts(state.entries).length===1,'Side switch counted twice');
                    const bottle={id:id(),kind:'bottle',type:'Formula',start:Date.now(),end:null,ml:90,note:''};
                    await commit({...state,entries:[bottle,...state.entries]},'Test');
                }
                if (task==='seed'||task==='reload') {
                    check(state.entries.length===3,'Incorrect record count');
                    check(document.querySelector('.side-head')?.textContent.includes('Right'),'Bottle overrode last side');
                    check(document.querySelector('.stats strong')?.textContent==='2','Wrong count after bottle');
                } else if (task==='active') {
                    await handle('start:Left');
                    check(active()?.type==='Left','No active timer');
                }
                return 'ok';
                """, arguments: ["task": task], in: nil, in: .page) { result in
                    switch result {
                    case .failure(let error):
                        self.recordCheck(task, "JS integration failure: " + String(describing: error))
                    case .success:
                        let expected = task == "active" ? "Left" : "Right"
                        guard let last = NursingSnapshot.read()?.last,
                              last.side == expected, last.active == (task == "active") else {
                            self.recordCheck(task, "The App Group snapshot was unavailable or incorrect")
                            return
                        }
                        self.recordCheck(task, "ok")
                    }
            }
        }
    }

    func checkLink(_ action: String) {
        guard let task = ProcessInfo.processInfo.environment["NURSING_TEST"] else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.55) { [weak self] in
            guard let self = self else { return }
            self.web.callAsyncJavaScript("""
                let ok = false;
                if(task==='active') ok = !sheet.open && !!document.querySelector('.timer') && state.entries.length===4;
                else if (target==='bottle') ok=sheet.open && !!document.querySelector('input[name=volume]');
                else ok=sheet.open && document.querySelector('input[name=type]:checked')?.value.toLowerCase()===target;
                const unchanged=state.entries.length===(task==='active'?4:3);
                if(sheet.open) sheet.close();
                return ok && unchanged;
                """, arguments: ["task":task,"target":action], in:nil, in:.page) { result in
                    let good = (try? result.get() as? Bool) == true
                    self.recordCheck(task + "-" + action, good ? "ok" : "Link failed to open expected form or mutated log")
            }
        }
    }
}

// Uses the extension's SwiftUI view in the simulator host, outside SpringBoard.
struct NursingGallery: View {
    private func sample(_ side: String?, _ active: Bool, _ small: Bool) -> some View {
        let summary = side.map { NursingSnapshot(side:$0, date:Date().addingTimeInterval(-3900), active:active) }
        let entry = SideEntry(date:Date(), snapshot:.init(last:summary))
        return PipWidgetView(entry:entry, labSmall:small)
            .padding(15).frame(width:small ? 158 : 332, height:158)
            .background(Color(UIColor.secondarySystemBackground))
            .clipShape(RoundedRectangle(cornerRadius:24))
    }
    var body: some View {
        VStack(alignment:.leading, spacing:16) {
            Text("Nursing").font(.title.bold())
            HStack(spacing:16) {
                sample("Left",false,true)
                sample("Right",true,true)
            }
            sample("Right",false,false)
            sample("Left",true,false)
        }.padding(12)
    }
}
#endif
