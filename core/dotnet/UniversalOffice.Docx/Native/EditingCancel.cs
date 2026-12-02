namespace UniversalOffice.Native;

/// <summary>
/// The native flag of a <see cref="CancellationToken"/> for ONE Editing call (S7: <c>Replace</c> and its kin),
/// the same mechanism as the PDF: a <c>UoCancel</c> raised from the token's registration, checked by the native
/// core at every occurrence and every 256 items of the walks inside one. A token that cannot be cancelled passes
/// the null flag (the call then runs as in 0.9, without the undo journal). Use in a <c>using</c> declaration
/// created BEFORE the document lock is taken, so a token already cancelled throws at once.
/// </summary>
internal sealed class EditingCancel : IDisposable
{
    private static readonly CancelHandle None = new();
    private readonly CancelHandle? _flag;
    private readonly CancellationTokenRegistration _registration;

    internal EditingCancel(CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        Token = ct;
        if (!ct.CanBeCanceled) return;
        _flag = NativeMethods.CancelNew();
        _registration = ct.Register(static c => NativeMethods.CancelRaise((CancelHandle)c!), _flag);
    }

    internal CancellationToken Token { get; }

    /// <summary>The flag to pass to the export (the null handle when the token cannot be cancelled).</summary>
    internal CancelHandle Handle => _flag ?? None;

    /// <summary>Throws for a non-zero status; <c>CANCELLED</c> is <see cref="OperationCanceledException"/> with the token.</summary>
    internal void Check(int status) => EditingErrors.Check(status, Token);

    public void Dispose()
    {
        // the registration first: it waits for a running callback, which still uses the flag
        _registration.Dispose();
        _flag?.Dispose();
    }
}
