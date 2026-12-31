using System;
using System.Text;
using System.Windows.Automation;
using System.Management;
using System.Collections.Generic;
class Picker {
 [System.Runtime.InteropServices.DllImport("user32.dll")]
 static extern bool SetWindowPos(IntPtr hwnd, IntPtr order,int x,int y,int w,int h,uint flags);
 static void Main(string[] args){
  Console.OutputEncoding=Encoding.UTF8;
  try{Run(args);}catch(Exception e){Console.WriteLine(e.GetType().Name+" "+e.Message);}
 }
 static void Run(string[] args){
  int id=int.Parse(args[0]);
  var ids=new HashSet<int>{id};
  using(var q=new ManagementObjectSearcher("select ProcessId,ParentProcessId from Win32_Process where Name='msedgewebview2.exe'")){
   var list=q.Get();
   for(int i=0;i<4;i++)foreach(ManagementObject p in list)
    if(ids.Contains(Convert.ToInt32(p["ParentProcessId"])))ids.Add(Convert.ToInt32(p["ProcessId"]));
  }
  var windows=AutomationElement.RootElement.FindAll(TreeScope.Children,Condition.TrueCondition);
  foreach(AutomationElement w in windows){
   if(!ids.Contains(w.Current.ProcessId))continue;
   if(args.Length==2&&args[1]=="focus"){
     if(w.Current.ProcessId==id&&w.Current.Name=="Together"){
       // Keep the test marker unobscured until the temporary receiver exits.
       if(!SetWindowPos((IntPtr)w.Current.NativeWindowHandle,(IntPtr)(-1),0,0,0,0,3))
         throw new Exception("Cannot bring test marker to top");
       return;
     }
     continue;
   }
   bool single=args.Length==2&&args[1]=="window";
   var tab=w.FindFirst(TreeScope.Descendants,new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.TabItem),new PropertyCondition(AutomationElement.NameProperty,single?"窗口":"整个屏幕")));
   if(tab==null)continue;
   var picker=w;
   ((SelectionItemPattern)tab.GetCurrentPattern(SelectionItemPattern.Pattern)).Select();
   System.Threading.Thread.Sleep(250);
   Func<string,AutomationElement> button=name=>picker.FindFirst(TreeScope.Descendants,new AndCondition(
    new PropertyCondition(AutomationElement.NameProperty,name),
    new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button)));
   if(single){
    foreach(AutomationElement x in picker.FindAll(TreeScope.Descendants,Condition.TrueCondition)){
      if(!x.Current.Name.Contains("Together Window Probe"))continue;
      x.SetFocus();
      object action;
      if(x.TryGetCurrentPattern(InvokePattern.Pattern,out action))((InvokePattern)action).Invoke();
      else if(x.TryGetCurrentPattern(SelectionItemPattern.Pattern,out action))((SelectionItemPattern)action).Select();
      else continue;
      for(int i=0;i<30;i++){
        System.Threading.Thread.Sleep(150);
        var share=button("共享");
        if(share!=null&&share.Current.IsEnabled){((InvokePattern)share.GetCurrentPattern(InvokePattern.Pattern)).Invoke();Console.WriteLine("window selected");return;}
      }
      Console.WriteLine("window confirmation unavailable");
      return;
    }
    throw new Exception("missing probe");
   }
   AutomationElement toggle=null;
   var candidates=picker.FindAll(TreeScope.Descendants,Condition.TrueCondition);
   foreach(AutomationElement x in candidates)if(x.Current.Name.Contains("系统音频"))toggle=x;
   if(toggle==null)throw new Exception("no system audio option");
   var audio=(TogglePattern)toggle.GetCurrentPattern(TogglePattern.Pattern);
   if(audio.Current.ToggleState==ToggleState.Off)audio.Toggle();
   System.Threading.Thread.Sleep(250);
   Console.WriteLine("audio "+audio.Current.ToggleState);
   var screen=button("整个屏幕");
   screen.SetFocus();
   ((InvokePattern)screen.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
   System.Threading.Thread.Sleep(1000);
   foreach(AutomationElement el in picker.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button))){
     if(el.Current.Name.Contains("共享")||el.Current.Name.Contains("屏幕"))Console.WriteLine("option "+el.Current.Name+" "+el.Current.IsEnabled);
     if(el.Current.Name=="共享(含音频)"&&el.Current.IsEnabled){((InvokePattern)el.GetCurrentPattern(InvokePattern.Pattern)).Invoke();return;}
   }
   Console.WriteLine("share confirmation missing");
   return;
  }
  throw new Exception("No screen picker in this test instance");
 }
}
