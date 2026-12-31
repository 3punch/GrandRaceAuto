// =========================================================
// Grand Race Auto — SkillChainHook
// Runtime bridge so a car's SkillChain can raise drift/chain
// popups without the game layer depending on the UI layer directly.
// =========================================================
namespace GrandRaceAuto.Game
{
    public static class SkillChainHook
    {
        public static System.Action<string, int> OnDrift;
    }
}
