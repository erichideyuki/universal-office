using System.Runtime.InteropServices;

namespace UniversalOffice.Native;

/// <summary>The Word conversions of the C ABI besides the PDF (core/crates/uo-ffi/src/docx_text.rs): .doc → .docx and
/// .docx/.doc → Markdown or HTML.</summary>
internal static unsafe partial class DocxTextNative
{
    internal const uint DocNoDocProps = 1;

    internal const uint TextTrusted = 1;
    internal const uint TextOmitImages = 2;
    internal const uint TextFragment = 4;

    [StructLayout(LayoutKind.Sequential)]
    internal struct DocJob
    {
        public uint Size;
        public uint Flags;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct TextJob
    {
        public uint Size;
        public uint Flags;
        public byte* Title;
        public nuint TitleLen;
    }

    [LibraryImport(NativeMethods.Library, EntryPoint = "uo_doc_is_word_binary")]
    internal static partial int IsWordBinary(byte* data, nuint len, uint* result);

    [LibraryImport(NativeMethods.Library, EntryPoint = "uo_doc_to_docx")]
    internal static partial int DocToDocx(byte* data, nuint len, DocJob* job, out BufferHandle docx);

    [LibraryImport(NativeMethods.Library, EntryPoint = "uo_docx_to_text")]
    internal static partial int DocxToText(byte* data, nuint len, uint format, TextJob* job, out BufferHandle text);
}
