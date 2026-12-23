using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using VRC.SDK3.Avatars.ScriptableObjects;
using VRC.SDKBase;

public static class AvatarPoserSetup
{
    const string Toggle = "PoseMode";
    const string Folder = "Assets/Posing";

    const float Range = 2f;

    static readonly (string param, string muscle, float start)[] Joints =
    {
        ("LArmUp",      "Left Arm Down-Up",           -0.6f),
        ("LArmFront",   "Left Arm Front-Back",         0.3f),
        ("LArmTwist",   "Left Arm Twist In-Out",       0f),
        ("LElbow",      "Left Forearm Stretch",        1f),
        ("LWrist",      "Left Hand Down-Up",           0f),
        ("RArmUp",      "Right Arm Down-Up",          -0.6f),
        ("RArmFront",   "Right Arm Front-Back",        0.3f),
        ("RArmTwist",   "Right Arm Twist In-Out",      0f),
        ("RElbow",      "Right Forearm Stretch",       1f),
        ("RWrist",      "Right Hand Down-Up",          0f),
        ("LLegFront",   "Left Upper Leg Front-Back",   0.6f),
        ("LLegSide",    "Left Upper Leg In-Out",       0f),
        ("LKnee",       "Left Lower Leg Stretch",      1f),
        ("LFootPitch",  "Left Foot Up-Down",          -0.5f),
        ("LFootTwist",  "Left Foot Twist In-Out",      0f),
        ("RLegFront",   "Right Upper Leg Front-Back",  0.6f),
        ("RLegSide",    "Right Upper Leg In-Out",      0f),
        ("RKnee",       "Right Lower Leg Stretch",     1f),
        ("RFootPitch",  "Right Foot Up-Down",         -0.5f),
        ("RFootTwist",  "Right Foot Twist In-Out",     0f),
        ("SpineFront",  "Spine Front-Back",            0f),
        ("SpineSide",   "Spine Left-Right",            0f),
        ("SpineTwist",  "Spine Twist Left-Right",      0f),
        ("HeadNod",     "Head Nod Down-Up",            0f),
        ("HeadTurn",    "Head Turn Left-Right",        0f),
        ("Height",      "RootT.y",                     1f),
    };

    static float Start(string muscle, float start) => muscle == "RootT.y" ? start : start / Range;

    [MenuItem("Tools/Avatar Poser Setup")]
    static void Run()
    {
        var avatar = Selection.activeGameObject
            ? Selection.activeGameObject.GetComponent<VRCAvatarDescriptor>()
            : null;
        if (avatar == null) { Say("Select your avatar first."); return; }

        var parameters = avatar.expressionParameters;
        if (!avatar.customExpressions || parameters == null)
        {
            Say("Assign an Expressions Menu and Parameters asset first.");
            return;
        }

        int index = System.Array.FindIndex(avatar.baseAnimationLayers,
            l => l.type == VRCAvatarDescriptor.AnimLayerType.Action);
        if (index < 0) { Say("No Action layer found. This needs a humanoid avatar."); return; }

        var layer = avatar.baseAnimationLayers[index];
        var current = layer.isDefault ? null : layer.animatorController as AnimatorController;
        bool installed = current != null && current.parameters.Any(p => p.name == Toggle);

        string source = current != null
            ? AssetDatabase.GetAssetPath(current)
            : AssetDatabase.FindAssets("vrc_AvatarV3ActionLayer t:AnimatorController")
                .Select(AssetDatabase.GUIDToAssetPath).FirstOrDefault();
        var original = string.IsNullOrEmpty(source)
            ? null : AssetDatabase.LoadAssetAtPath<AnimatorController>(source);
        if (original == null)
        {
            Say("Couldn't find a usable Action controller. Import the SDK's AV3 Demo Assets sample.");
            return;
        }
        var required = installed ? "Posing" : "WaitForActionOrAFK";
        if (Find(original.layers[0].stateMachine, required) == null)
        {
            Say($"No {required} state in your Action controller. Nothing was changed.");
            return;
        }

        var existing = parameters.parameters.Select(p => p.name).ToHashSet();
        int needed = Joints.Count(j => !existing.Contains(j.param)) * 8
                     + (existing.Contains(Toggle) ? 0 : 1);
        int free = VRCExpressionParameters.MAX_PARAMETER_COST - parameters.CalcTotalCost();
        if (needed > free) { Say($"Posing needs {needed} synced bits but only {free} are free."); return; }

        if (!AssetDatabase.IsValidFolder(Folder)) AssetDatabase.CreateFolder("Assets", "Posing");

        var controller = original;
        BlendTree root;
        if (installed)
        {
            root = Find(controller.layers[0].stateMachine, "Posing").motion as BlendTree;
            if (root == null) { Say("The Posing state has no blend tree. Nothing was changed."); return; }
        }
        else
        {
            string copy = AssetDatabase.GenerateUniqueAssetPath(Folder + "/PosingAction.controller");
            AssetDatabase.CopyAsset(source, copy);
            controller = AssetDatabase.LoadAssetAtPath<AnimatorController>(copy);
            root = BuildStates(controller);
        }

        foreach (var child in root.children)
            if (child.motion is BlendTree old) Object.DestroyImmediate(old, true);
        root.children = new ChildMotion[0];

        foreach (var joint in Joints)
        {
            if (controller.parameters.All(p => p.name != joint.param))
                controller.AddParameter(joint.param, AnimatorControllerParameterType.Float);

            var tree = NewTree(controller, joint.param, BlendTreeType.Simple1D);
            tree.blendParameter = joint.param;
            tree.useAutomaticThresholds = false;
            tree.AddChild(Clip(joint.param + "_min", joint.muscle, -1f), -1f);
            tree.AddChild(Clip(joint.param + "_max", joint.muscle, 1f), 1f);

            root.AddChild(tree);
            var children = root.children;
            children[children.Length - 1].directBlendParameter = "One";
            root.children = children;
        }

        var animatorParams = controller.parameters;
        foreach (var p in animatorParams)
            foreach (var joint in Joints)
                if (p.name == joint.param) p.defaultFloat = Start(joint.muscle, joint.start);
        controller.parameters = animatorParams;

        LockMovement(controller, "Posing", true);
        LockMovement(controller, "PosingOff", false);
        EditorUtility.SetDirty(root);
        SetHead(controller, "Posing", VRC_AnimatorTrackingControl.TrackingType.Animation);
        SetHead(controller, "PosingOff", VRC_AnimatorTrackingControl.TrackingType.Tracking);
        EditorUtility.SetDirty(controller);

        var list = parameters.parameters.ToList();
        if (!existing.Contains(Toggle))
            list.Add(Param(Toggle, VRCExpressionParameters.ValueType.Bool, 0f));
        foreach (var joint in Joints)
            if (!existing.Contains(joint.param))
                list.Add(Param(joint.param, VRCExpressionParameters.ValueType.Float, 0f));
        foreach (var p in list)
            foreach (var joint in Joints)
                if (p.name == joint.param) p.defaultValue = Start(joint.muscle, joint.start);
        parameters.parameters = list.ToArray();
        EditorUtility.SetDirty(parameters);

        Undo.RecordObject(avatar, "Set up posing");
        avatar.customizeAnimationLayers = true;
        layer.isDefault = false;
        layer.animatorController = controller;
        avatar.baseAnimationLayers[index] = layer;
        EditorUtility.SetDirty(avatar);
        PrefabUtility.RecordPrefabInstancePropertyModifications(avatar);
        AssetDatabase.SaveAssets();

        Say("Done. Save, upload the avatar, then use OSC > Reset Config in VRChat.");
    }

    static BlendTree BuildStates(AnimatorController controller)
    {
        controller.AddParameter(Toggle, AnimatorControllerParameterType.Bool);
        controller.AddParameter(new AnimatorControllerParameter
        {
            name = "One", type = AnimatorControllerParameterType.Float, defaultFloat = 1f
        });

        var root = NewTree(controller, "Pose", BlendTreeType.Direct);

        var machine = controller.layers[0].stateMachine;
        var wait = Find(machine, "WaitForActionOrAFK");
        var on = machine.AddState("Posing");
        on.motion = root;
        var off = machine.AddState("PosingOff");

        var toOn = wait.AddTransition(on);
        toOn.hasExitTime = false;
        toOn.duration = 0.25f;
        toOn.AddCondition(AnimatorConditionMode.If, 0, Toggle);

        var toOff = on.AddTransition(off);
        toOff.hasExitTime = false;
        toOff.duration = 0.25f;
        toOff.AddCondition(AnimatorConditionMode.IfNot, 0, Toggle);

        var back = off.AddTransition(wait);
        back.hasExitTime = true;
        back.exitTime = 1f;
        back.duration = 0.1f;

        Behaviours(on, 1f, VRC_AnimatorTrackingControl.TrackingType.Animation);
        Behaviours(off, 0f, VRC_AnimatorTrackingControl.TrackingType.Tracking);
        return root;
    }

    static VRCExpressionParameters.Parameter Param(
        string name, VRCExpressionParameters.ValueType type, float start) =>
        new VRCExpressionParameters.Parameter
        {
            name = name, valueType = type, defaultValue = start,
            saved = false, networkSynced = true
        };

    static BlendTree NewTree(AnimatorController owner, string name, BlendTreeType type)
    {
        var tree = new BlendTree { name = name, blendType = type, hideFlags = HideFlags.HideInHierarchy };
        AssetDatabase.AddObjectToAsset(tree, owner);
        return tree;
    }

    static AnimationClip Clip(string name, string muscle, float value)
    {
        string path = $"{Folder}/{name}.anim";
        var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(path);
        if (clip == null)
        {
            clip = new AnimationClip();
            AssetDatabase.CreateAsset(clip, path);
        }
        bool height = muscle == "RootT.y";
        clip.SetCurve("", typeof(Animator), muscle,
            AnimationCurve.Constant(0, 1, height ? Mathf.Lerp(0.1f, 1f, (value + 1f) / 2f) : value * Range));
        if (height)
        {
            foreach (var axis in new[] { "x", "y", "z", "w" })
                clip.SetCurve("", typeof(Animator), "RootQ." + axis,
                    AnimationCurve.Constant(0, 1, axis == "w" ? 1f : 0f));
            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopBlendPositionY = true;
            settings.keepOriginalPositionY = true;
            settings.loopBlendOrientation = true;
            settings.keepOriginalOrientation = true;
            AnimationUtility.SetAnimationClipSettings(clip, settings);
        }
        EditorUtility.SetDirty(clip);
        return clip;
    }

    static void Behaviours(AnimatorState state, float weight, VRC_AnimatorTrackingControl.TrackingType type)
    {
        var playable = state.AddStateMachineBehaviour<VRCPlayableLayerControl>();
        playable.layer = VRC_PlayableLayerControl.BlendableLayer.Action;
        playable.goalWeight = weight;
        playable.blendDuration = 0.25f;

        var control = state.AddStateMachineBehaviour<VRCAnimatorTrackingControl>();
        control.trackingLeftHand = type;
        control.trackingRightHand = type;
        control.trackingLeftFoot = type;
        control.trackingRightFoot = type;
        control.trackingHip = type;
    }

    static void SetHead(AnimatorController controller, string stateName,
        VRC_AnimatorTrackingControl.TrackingType type)
    {
        var state = Find(controller.layers[0].stateMachine, stateName);
        if (state == null) return;
        foreach (var control in state.behaviours.OfType<VRCAnimatorTrackingControl>())
        {
            control.trackingHead = type;
            EditorUtility.SetDirty(control);
        }
    }

    static void LockMovement(AnimatorController controller, string stateName, bool locked)
    {
        var state = Find(controller.layers[0].stateMachine, stateName);
        if (state == null) return;
        var control = state.behaviours.OfType<VRCAnimatorLocomotionControl>().FirstOrDefault();
        if (control == null) control = state.AddStateMachineBehaviour<VRCAnimatorLocomotionControl>();
        control.disableLocomotion = locked;
        EditorUtility.SetDirty(control);
    }

    static AnimatorState Find(AnimatorStateMachine machine, string name)
    {
        foreach (var child in machine.states)
            if (child.state.name == name) return child.state;
        foreach (var sub in machine.stateMachines)
        {
            var found = Find(sub.stateMachine, name);
            if (found != null) return found;
        }
        return null;
    }

    static void Say(string message) => EditorUtility.DisplayDialog("Posing", message, "OK");
}
